import type { z } from 'zod'
import { sql } from 'kysely'
import { t } from '#shared/i18n'
import { newId, type DrugId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { SOURCE_LABEL, drugInput, type Source, type drugPatch } from '#shared/schemas/stock'
import { matchDrugs } from '#shared/utils/drugMatch'
import { isCorrection, isIncoming, type Batch, type DrugCandidate, type DrugDetail, type MovementRow, type StockRow, type StockState } from '#shared/types/stock'
import { bedCode } from '#shared/utils/beds'
import { DAY_MS, formatMonth, formatShortDateTime, localMonth, monthRange } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import { quantityText, unitText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { requirePin } from './auth'
import { AppError, ValidationError, applyPatch, notFound } from './errors'
import { checkFields, drugDetail, listFieldDefs, readFields, readableFields } from './fields'

const stateOf = (stock: number, min: number): StockState => (stock <= 0 ? 'out' : stock < min ? 'low' : 'ok')

type Move = { kind: string; quantity: number; batch: string | null; expiresOn: string | null }

/**
 * What is left of each delivery: the movements are replayed in order, and every pack taken
 * comes from the earliest-expiring batch on the shelf at that moment. Returns and recounts
 * that add packs go to the earliest-expiring batch (or "без серії" when there is none).
 */
export function batchesLeft(moves: Move[]): Batch[] {
  const shelf: Batch[] = []
  const byExpiry = () => shelf.sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
  for (const m of moves) {
    if (isIncoming(m.kind)) {
      const same = shelf.find((b) => b.batch === m.batch && b.expiresOn === m.expiresOn)
      if (same) same.left += m.quantity
      else shelf.push({ batch: m.batch, expiresOn: m.expiresOn, left: m.quantity })
      byExpiry()
    } else if (m.quantity < 0) {
      let need = -m.quantity
      for (const b of byExpiry()) {
        const take = Math.min(b.left, need)
        b.left -= take
        need -= take
        if (!need) break
      }
    } else if (m.quantity > 0) {
      const target = byExpiry().find((b) => b.left > 0) ?? shelf[0]
      if (target) target.left += m.quantity
      else shelf.push({ batch: null, expiresOn: null, left: m.quantity })
    }
  }
  return byExpiry().filter((b) => b.left > 0)
}

async function ledger(db: Db, drugId?: string) {
  let q = db.selectFrom('stock_movements').select(['id', 'drug_id', 'kind', 'quantity', 'batch', 'expires_on', 'created_at'])
  if (drugId) q = q.where('drug_id', '=', drugId as DrugId)
  return q.orderBy('created_at').orderBy(sql`rowid`).execute()
}

/**
 * The stock page: every active drug with what is left, how fast it goes and what expires first.
 * @param now the clock, for the week's use
 */
export async function listStock(db: Db, now = new Date()): Promise<StockRow[]> {
  const [drugs, moves, defs] = await Promise.all([
    db.selectFrom('drugs').selectAll().orderBy('name').execute(),
    ledger(db),
    listFieldDefs(db, 'drug'),
  ])
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString()
  return drugs.filter((d) => d.active === 1).map((d): StockRow => {
    const own = moves.filter((m) => m.drug_id === d.id)
    const stock = own.reduce((sum, m) => sum + m.quantity, 0)
    const usedWeek = -own.filter((m) => (m.kind === 'administer' || m.kind === 'correction') && m.created_at >= weekAgo).reduce((sum, m) => sum + m.quantity, 0)
    const batches = batchesLeft(own.map((m) => ({ kind: m.kind, quantity: m.quantity, batch: m.batch, expiresOn: m.expires_on })))
    return {
      id: d.id, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit,
      stock, minStock: d.min_stock, usedWeek: Math.max(0, usedWeek),
      daysLeft: usedWeek > 0 ? Math.floor(stock / (usedWeek / 7)) : null,
      nearestExpiry: batches.find((b) => b.expiresOn)?.expiresOn ?? null,
      state: stateOf(stock, d.min_stock), active: true,
    }
  })
}

/** A delivery's source in the reader's language; an unknown stored value stays as written. */
const sourceText = (source: string | null) => {
  const key = SOURCE_LABEL[(source ?? 'other') as Source]
  return key ? t(key) : source ?? ''
}

/**
 * One drug: its data, stock and batches, and every movement of one month with the running balance.
 * @param month YYYY-MM, this month by default
 */
export async function getDrug(db: Db, id: string, month = localMonth()): Promise<DrugDetail> {
  const d = await db.selectFrom('drugs').selectAll().where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const [rows, defs] = await Promise.all([
    db.selectFrom('stock_movements as m')
      .leftJoin('users', 'users.id', 'm.user_id')
      .leftJoin('administrations as a', 'a.id', 'm.administration_id')
      .leftJoin('administrations as orig', 'orig.id', 'a.corrects_id')
      .leftJoin('admissions', 'admissions.id', 'a.admission_id')
      .leftJoin('patients', 'patients.id', 'admissions.patient_id')
      .leftJoin('beds', 'beds.id', 'a.bed_id')
      .leftJoin('rooms', 'rooms.id', 'beds.room_id')
      .select([
        'm.id', 'm.kind', 'm.quantity', 'm.batch', 'm.expires_on', 'm.source', 'm.document', 'm.created_at', 'm.fields',
        'users.name as by', 'a.id as administrationId', 'a.reason', 'a.given_at as givenAt',
        'orig.quantity as origQuantity', 'orig.recorded_at as origRecorded',
        'patients.last_name', 'patients.first_name', 'rooms.name as room', 'beds.number as bedNumber',
      ])
      .where('m.drug_id', '=', d.id).orderBy('m.created_at').orderBy(sql`m.rowid`).execute(),
    listFieldDefs(db, 'drug'),
  ])
  const corrected = new Set((await db.selectFrom('administrations').select('corrects_id').where('drug_id', '=', d.id).where('corrects_id', 'is not', null).execute()).map((r) => r.corrects_id))

  let balance = 0
  const all: MovementRow[] = rows.map((r) => {
    balance += r.quantity
    const patient = r.last_name && r.first_name ? fullName(r.last_name, r.first_name) : ''
    const bed = r.room && r.bedNumber ? t('stock.movement.bed', { bed: bedCode(r.room, r.bedNumber) }) : ''
    const kind = r.kind
    const note = isIncoming(kind)
      ? [r.document && t('stock.movement.document', { document: r.document }), r.batch && t('stock.movement.batch', { batch: r.batch }), r.expires_on && t('stock.movement.until', { date: formatMonth(r.expires_on, '') })].filter(Boolean).join(', ')
      : kind === 'correction'
        ? `${t('stock.movement.correction', { when: r.origRecorded ? formatShortDateTime(r.origRecorded) : '', from: r.origQuantity ?? '?', to: (r.origQuantity ?? 0) - r.quantity, unit: unitText(d.unit) })}${r.reason ? `. ${r.reason}` : ''}`
        : kind === 'adjust' ? String(readFields(r.fields)['reason'] ?? '') : bed
    return {
      id: r.id, at: r.created_at, kind, who: kind === 'receive' ? sourceText(r.source) : kind === 'adjust' ? t('stock.movement.recount') : kind === 'opening' ? t('stock.movement.opening') : patient,
      note, quantity: r.quantity, balance, by: r.by ?? '', corrected: kind === 'administer' && corrected.has(r.administrationId),
    }
  })
  const stock = balance
  const [from, to] = monthRange(month)
  const inMonth = all.filter((m) => m.at >= from && m.at < to)
  return {
    id: d.id, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit, minStock: d.min_stock, active: d.active === 1,
    fields: readFields(d.fields), stock, state: stateOf(stock, d.min_stock), batches: batchesLeft(rows.map((r) => ({ kind: r.kind, quantity: r.quantity, batch: r.batch, expiresOn: r.expires_on }))), month,
    movements: inMonth.reverse(),
    summary: {
      received: inMonth.filter((m) => m.kind === 'receive').reduce((s, m) => s + m.quantity, 0),
      writtenOff: -inMonth.filter((m) => m.kind === 'administer').reduce((s, m) => s + m.quantity, 0),
      corrections: inMonth.filter((m) => isCorrection(m.kind)).length,
    },
    fieldsText: readableFields(defs, 'drug', readFields(d.fields)),
  }
}

async function activeDrug(db: Db, id: string) {
  const d = await db.selectFrom('drugs').select(['id', 'name', 'unit']).where('id', '=', id as DrugId).where('active', '=', 1).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  return d
}
/**
 * Who signs a stock change. A person in the app signs with their PIN. A key with stock.receive or
 * stock.recount (SIGNED_BY_KEY) signs by being that key: the change is in its person's name and
 * the action log names the key. No PIN ever passes through a key.
 */
async function signed(db: Db, user: CurrentUser, pin: string | undefined) {
  if (user.via) return
  await requirePin(db, user.id as UserId, pin)
}
const stockOf = async (db: Db, drugId: string) => (await ledger(db, drugId)).reduce((s, m) => s + m.quantity, 0)

/** Each line's drug, active, or one error naming every line whose drug isn't there. */
async function lineDrugs(db: Db, lines: { drugId: string }[], path: string) {
  const [rows, defs] = await Promise.all([db.selectFrom('drugs').select(['id', 'name', 'unit', 'fields']).where('active', '=', 1).execute(), listFieldDefs(db, 'drug')])
  // With its strength, so two drugs of one name (Ондансетрон 4 мг and 8 мг) read apart in replies.
  const drugs = rows.map((d) => ({ id: d.id, name: d.name, unit: d.unit, detail: drugDetail(defs, d.fields) }))
  const byId = new Map(drugs.map((d) => [d.id as string, d]))
  const missing = lines.map((l, i) => (byId.has(l.drugId) ? null : { field: `${path}.${i}.drugId`, code: 'not_found', message: t('stock.errors.lineDrug', { id: l.drugId }) })).filter((e) => e !== null)
  if (missing.length) throw new ValidationError(missing)
  return lines.map((l) => byId.get(l.drugId)!)
}

type DeliveryLine = { drugId: string; quantity: number; expiresOn: string; batch: string | null }

/**
 * A delivery onto the ward's shelf: one document (the invoice), one source, its lines. All or
 * nothing: a line whose drug isn't there stops the whole delivery. Signed with the receiver's
 * PIN in the app, or by a key (an agent reading the invoice).
 * @param input.pin the receiver's PIN; left out when a key signs
 * @returns `{ message, lines }`: each line with the drug's stock after it
 * @throws ValidationError 422 `not_found` for every line whose drug isn't active, 401 `invalid_pin`
 */
export async function receiveDelivery(db: Db, user: CurrentUser, input: { document: string | null; source: Source; lines: DeliveryLine[]; pin?: string }) {
  const drugs = await lineDrugs(db, input.lines, 'lines')
  await signed(db, user, input.pin)
  const at = new Date().toISOString()
  await db.transaction().execute(async (trx) => {
    for (const [i, l] of input.lines.entries()) {
      await trx.insertInto('stock_movements').values({
        id: newId('movement'), drug_id: drugs[i]!.id, kind: 'receive', quantity: l.quantity, batch: l.batch, expires_on: l.expiresOn, source: input.source,
        document: input.document, administration_id: null, user_id: user.id as UserId, created_at: at, fields: '{}',
      }).execute()
    }
  })
  for (const [i, l] of input.lines.entries()) await audit(db, { userId: user.id, action: 'receive', object: 'drug', objectId: drugs[i]!.id, data: { quantity: l.quantity, batch: l.batch, document: input.document } })
  const lines = await Promise.all(input.lines.map(async (l, i) => ({ drugId: l.drugId, drug: drugs[i]!.name, detail: drugs[i]!.detail, quantity: l.quantity, unit: drugs[i]!.unit, batch: l.batch, expiresOn: l.expiresOn, stock: await stockOf(db, l.drugId) })))
  const message = lines.length === 1
    ? t('stock.receive.done', { amount: quantityText(lines[0]!.quantity, lines[0]!.unit), drug: lines[0]!.drug })
    : t('stock.receive.deliveryDone', { count: lines.length, document: input.document ?? '—' })
  return { message, lines }
}

/** One line received in the app, signed with the receiver's PIN: the same as a delivery of one. */
export async function receive(db: Db, user: CurrentUser, input: DeliveryLine & { document: string | null; source: Source; pin: string }) {
  const { document, source, pin, ...line } = input
  return receiveDelivery(db, user, { document, source, pin, lines: [line] })
}

/**
 * After counting one drug on the shelf: record the difference, with a reason, signed.
 * @throws AppError 404, 422 `no_change` when the count matches the books, 401 `invalid_pin`
 */
export async function adjust(db: Db, user: CurrentUser, input: { drugId: string; actual: number; reason: string; pin?: string }) {
  const d = await activeDrug(db, input.drugId)
  const current = (await ledger(db, d.id)).reduce((s, m) => s + m.quantity, 0)
  if (current === input.actual) throw new AppError(422, 'no_change', t('stock.adjust.alreadyCounted', { stock: input.actual, unit: unitText(d.unit) }), 'actual')
  await signed(db, user, input.pin)
  await db.insertInto('stock_movements').values({
    id: newId('movement'), drug_id: d.id, kind: 'adjust', quantity: input.actual - current, batch: null, expires_on: null, source: null,
    document: null, administration_id: null, user_id: user.id as UserId, created_at: new Date().toISOString(), fields: JSON.stringify({ reason: input.reason }),
  }).execute()
  await audit(db, { userId: user.id, action: 'adjust', object: 'drug', objectId: d.id, data: { from: current, to: input.actual, reason: input.reason } })
  return { message: t('stock.adjust.done', { drug: d.name, stock: input.actual, unit: unitText(d.unit) }) }
}

/**
 * An inventory: what was counted on the shelf, drug by drug, each with a reason. A drug whose
 * count matches the books is listed as unchanged; the rest get a correction in one go. Signed with
 * a PIN in the app, or by a key with stock.recount.
 * @returns `{ message, changed, unchanged }`
 * @throws ValidationError 422 `counted_twice`, `not_found`; 401 `invalid_pin`
 */
export async function recount(db: Db, user: CurrentUser, input: { counts: { drugId: string; actual: number; reason: string }[]; pin?: string }) {
  const twice = input.counts.map((c, i) => (input.counts.findIndex((x) => x.drugId === c.drugId) !== i ? { field: `counts.${i}.drugId`, code: 'counted_twice', message: t('stock.validation.countedTwice') } : null)).filter((e) => e !== null)
  if (twice.length) throw new ValidationError(twice)
  const drugs = await lineDrugs(db, input.counts, 'counts')
  await signed(db, user, input.pin)
  const at = new Date().toISOString()
  const before = await Promise.all(input.counts.map((c) => stockOf(db, c.drugId)))
  const changed: { drugId: string; drug: string; detail: string; unit: string; from: number; to: number }[] = []
  const unchanged: { drugId: string; drug: string; detail: string; unit: string; stock: number }[] = []
  await db.transaction().execute(async (trx) => {
    for (const [i, c] of input.counts.entries()) {
      const d = drugs[i]!
      if (before[i] === c.actual) { unchanged.push({ drugId: c.drugId, drug: d.name, detail: d.detail, unit: d.unit, stock: c.actual }); continue }
      await trx.insertInto('stock_movements').values({
        id: newId('movement'), drug_id: d.id, kind: 'adjust', quantity: c.actual - before[i]!, batch: null, expires_on: null, source: null,
        document: null, administration_id: null, user_id: user.id as UserId, created_at: at, fields: JSON.stringify({ reason: c.reason }),
      }).execute()
      changed.push({ drugId: c.drugId, drug: d.name, detail: d.detail, unit: d.unit, from: before[i]!, to: c.actual })
    }
  })
  for (const c of changed) await audit(db, { userId: user.id, action: 'adjust', object: 'drug', objectId: c.drugId, data: { from: c.from, to: c.to, reason: input.counts.find((x) => x.drugId === c.drugId)?.reason } })
  return { message: t('stock.adjust.recounted', { changed: changed.length, unchanged: unchanged.length }), changed, unchanged }
}

/**
 * Take a drug off the ward's list (archived: true) or bring it back (false). Refused while any is
 * on the shelf: recount or use it up first. Its history, journal lines and reports stay.
 * @throws AppError 409 `drug_in_stock`
 */
export async function setDrugArchived(db: Db, user: CurrentUser, id: string, archived: boolean) {
  const d = await db.selectFrom('drugs').select(['id', 'name', 'unit']).where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const left = await stockOf(db, d.id)
  if (archived && left !== 0) throw new AppError(409, 'drug_in_stock', t('stock.archive.inStock', { drug: d.name, amount: quantityText(left, d.unit) }))
  await db.updateTable('drugs').set({ active: archived ? 0 : 1 }).where('id', '=', d.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'drug', objectId: d.id, data: { name: d.name } })
  return { message: t(archived ? 'stock.archive.done' : 'stock.archive.restored', { drug: d.name }) }
}

/**
 * The shelf as it is when the ward starts: one movement per batch, for a drug with no history.
 * @throws AppError 409 `has_history` once anything is recorded for the drug
 */
export async function setOpeningStock(db: Db, user: CurrentUser, input: { drugId: string; batches: { quantity: number; expiresOn: string | null; batch: string | null }[] }) {
  const d = await activeDrug(db, input.drugId)
  const any = await db.selectFrom('stock_movements').select('id').where('drug_id', '=', d.id).executeTakeFirst()
  if (any) throw new AppError(409, 'has_history', t('stock.opening.hasHistory', { drug: d.name }), 'drugId')
  const at = new Date().toISOString()
  await db.insertInto('stock_movements').values(input.batches.map((b) => ({
    id: newId('movement'), drug_id: d.id, kind: 'opening' as const, quantity: b.quantity, batch: b.batch, expires_on: b.expiresOn, source: null,
    document: null, administration_id: null, user_id: user.id as UserId, created_at: at, fields: '{}',
  }))).execute()
  const total = input.batches.reduce((s, b) => s + b.quantity, 0)
  await audit(db, { userId: user.id, action: 'opening', object: 'drug', objectId: d.id, data: { quantity: total, batches: input.batches } })
  return { message: t('stock.opening.done', { drug: d.name, amount: quantityText(total, d.unit) }) }
}

type DrugInput = { name: string; unit: string; minStock: number; fields: Record<string, unknown>; allowSimilar?: boolean | undefined }

/**
 * The ward's drugs a typed, dictated or photographed name may mean, best first (see
 * shared/utils/drugMatch): same, other_strength (the same name, another strength), similar.
 * Archived drugs are included, so one is restored rather than added again.
 */
export async function findDrugs(db: Db, query: { name: string; detail?: string | null }, limit = 8): Promise<DrugCandidate[]> {
  const [rows, defs, moves] = await Promise.all([
    db.selectFrom('drugs').select(['id', 'name', 'unit', 'fields', 'active']).execute(),
    listFieldDefs(db, 'drug'),
    db.selectFrom('stock_movements').select(['drug_id', 'quantity']).execute(),
  ])
  const stock = new Map<string, number>()
  for (const m of moves) stock.set(m.drug_id, (stock.get(m.drug_id) ?? 0) + m.quantity)
  const list = rows.map((d) => ({ id: d.id as string, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit, active: d.active === 1 }))
  return matchDrugs(query, list, limit).map((m) => ({ ...m.drug, stock: m.drug.active ? stock.get(m.drug.id) ?? 0 : null, score: m.score, match: m.kind }))
}

/**
 * A new or renamed drug must not repeat one the ward has: a «same» match is refused, naming it,
 * unless the caller says it is another drug (allowSimilar). Close ones come back in similar.
 */
async function checkNotDuplicate(db: Db, name: string, fieldsJson: string, allow: boolean | undefined, self?: string) {
  const defs = await listFieldDefs(db, 'drug')
  const found = (await findDrugs(db, { name, detail: drugDetail(defs, fieldsJson) })).filter((c) => c.id !== self)
  const same = found.filter((c) => c.match === 'same')
  if (same.length && !allow) {
    throw new ValidationError([{ field: 'name', code: 'similar_drug', message: t('stock.editor.similar', { list: same.map((c) => [c.name, c.detail].filter(Boolean).join(', ')).join('; ') }), similar: same }])
  }
  return found
}

/**
 * Adds a drug to the ward's list.
 * @returns `{ id, message, ignored, similar }`: `similar`, the close drugs it was checked against
 * @throws ValidationError 422 `similar_drug` when the ward has it already under another spelling, unless `allowSimilar`
 */
export async function createDrug(db: Db, user: CurrentUser, input: DrugInput) {
  const id = newId('drug')
  const { json: fields, ignored } = await checkFields(db, 'drug', input.fields)
  const similar = await checkNotDuplicate(db, input.name, fields, input.allowSimilar)
  await db.insertInto('drugs').values({ id, name: input.name, unit: input.unit, min_stock: input.minStock, controlled: 0, active: 1, fields }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'drug', objectId: id, data: { name: input.name } })
  return { id, message: t('stock.editor.created', { name: input.name }), ignored, similar }
}

/**
 * Change a drug: only what the patch sends; of its fields, only the keys sent.
 * @returns the name, unit, minimum and fields as saved, and `ignored`
 * @throws AppError 404, ValidationError 422 `similar_drug` for a new name or strength the ward has already
 */
export async function updateDrug(db: Db, user: CurrentUser, id: string, patch: z.input<typeof drugPatch>) {
  const d = await db.selectFrom('drugs').selectAll().where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const input = applyPatch(drugInput, { name: d.name, unit: d.unit, minStock: d.min_stock, fields: {} }, patch)
  const { json: fields, values, ignored } = await checkFields(db, 'drug', input.fields, readFields(d.fields), { only: new Set(Object.keys(input.fields)) })
  if (input.name !== d.name || fields !== d.fields) await checkNotDuplicate(db, input.name, fields, patch.allowSimilar, d.id)
  await db.updateTable('drugs').set({ name: input.name, unit: input.unit, min_stock: input.minStock, fields }).where('id', '=', d.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'drug', objectId: d.id, data: { name: input.name } })
  return { message: t('stock.editor.saved'), name: input.name, unit: input.unit, minStock: input.minStock, fields: values, ignored }
}
