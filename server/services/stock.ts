import type { z } from 'zod'
import { sql } from 'kysely'
import { t } from '#shared/i18n'
import { newId, type DrugId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { SOURCE_LABEL, drugInput, type Source, type drugPatch } from '#shared/schemas/stock'
import { matchDrugs } from '#shared/utils/drugMatch'
import { MOVEMENT_KIND, type DrugCandidate, type DrugDetail, type MovementRow, type StockRow, type StockState } from '#shared/types/stock'
import { bedCode } from '#shared/utils/beds'
import { DAY_MS, formatMonth, formatShortDateTime, localMonth, monthRange } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import { quantityText, unitText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { requirePin } from './pins'
import { AppError, ValidationError, applyPatch, notFound } from './errors'
import { checkFields, drugDetail, listFieldDefs, readFields, readableFields } from './fields'
import { balance, batchesOf, insertMovements, ledger, stockByDrug, stockOf, termsOf, type LedgerRow } from './ledger'

const stateOf = (stock: number, min: number): StockState => (stock <= 0 ? 'out' : stock < min ? 'low' : 'ok')

/** Who changes stock or drugs: a person, or a key in its person's name (`via`). */
type StockActor = Pick<CurrentUser, 'id' | 'via'>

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
  const byDrug = new Map<string, LedgerRow[]>()
  for (const m of moves) {
    const own = byDrug.get(m.drug_id)
    if (own) own.push(m)
    else byDrug.set(m.drug_id, [m])
  }
  return drugs.filter((d) => d.active === 1).map((d): StockRow => {
    const own = byDrug.get(d.id) ?? []
    const stock = balance(own)
    const usedWeek = -balance(own.filter((m) => MOVEMENT_KIND[m.kind].use && m.created_at >= weekAgo))
    const batches = batchesOf(own)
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
    const note = MOVEMENT_KIND[kind].incoming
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
  const terms = termsOf(inMonth)
  return {
    id: d.id, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit, minStock: d.min_stock, active: d.active === 1,
    fields: readFields(d.fields), stock, state: stateOf(stock, d.min_stock), batches: batchesOf(rows), month,
    movements: inMonth.reverse(),
    summary: {
      received: terms.received,
      writtenOff: terms.writtenOff,
      corrections: inMonth.filter((m) => MOVEMENT_KIND[m.kind].term === 'corrections').length,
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
async function signed(db: Db, user: StockActor, pin: string | undefined) {
  if (user.via) return
  await requirePin(db, user.id as UserId, pin)
}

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
type Count = { drugId: string; actual: number; reason: string }

/**
 * A delivery onto the ward's shelf: one document (the invoice), one source, its lines. All or
 * nothing: a line whose drug isn't there stops the whole delivery. Signed with the receiver's
 * PIN in the app, or by a key (an agent reading the invoice).
 * @param input.pin the receiver's PIN; left out when a key signs
 * @returns `{ message, lines }`: each line with the drug's stock after it
 * @throws ValidationError 422 `not_found` for every line whose drug isn't active, 401 `invalid_pin`
 */
export async function receiveDelivery(db: Db, user: StockActor, input: { document: string | null; source: Source; lines: DeliveryLine[]; pin?: string }, now = new Date()) {
  const drugs = await lineDrugs(db, input.lines, 'lines')
  await signed(db, user, input.pin)
  await insertMovements(db, user, input.lines.map((l, i) => ({
    drugId: drugs[i]!.id, kind: 'receive', quantity: l.quantity, batch: l.batch, expiresOn: l.expiresOn, source: input.source, document: input.document,
  })), now)
  for (const [i, l] of input.lines.entries()) await audit(db, { userId: user.id, action: 'receive', object: 'drug', objectId: drugs[i]!.id, data: { quantity: l.quantity, batch: l.batch, document: input.document } }, now)
  const after = await stockByDrug(db, input.lines.map((l) => l.drugId))
  const lines = input.lines.map((l, i) => ({ drugId: l.drugId, drug: drugs[i]!.name, detail: drugs[i]!.detail, quantity: l.quantity, unit: drugs[i]!.unit, batch: l.batch, expiresOn: l.expiresOn, stock: after.get(l.drugId) ?? 0 }))
  const message = lines.length === 1
    ? t('stock.receive.done', { amount: quantityText(lines[0]!.quantity, lines[0]!.unit), drug: lines[0]!.drug })
    : t('stock.receive.deliveryDone', { count: lines.length, document: input.document ?? '—' })
  return { message, lines }
}

/** One line received in the app, signed with the receiver's PIN: the same as a delivery of one. */
export async function receive(db: Db, user: StockActor, input: DeliveryLine & { document: string | null; source: Source; pin: string }, now = new Date()) {
  const { document, source, pin, ...line } = input
  return receiveDelivery(db, user, { document, source, pin, lines: [line] }, now)
}

/**
 * An inventory: what was counted on the shelf, drug by drug, each with a reason. A drug whose
 * count matches the books is listed as unchanged; the rest get a correction in one go. Signed with
 * a PIN in the app, or by a key with stock.recount.
 * @returns `{ message, changed, unchanged }`
 * @throws ValidationError 422 `counted_twice`, `not_found`; 401 `invalid_pin`
 */
export async function recount(db: Db, user: StockActor, input: { counts: Count[]; pin?: string }, now = new Date()) {
  const twice = input.counts.map((c, i) => (input.counts.findIndex((x) => x.drugId === c.drugId) !== i ? { field: `counts.${i}.drugId`, code: 'counted_twice', message: t('stock.validation.countedTwice') } : null)).filter((e) => e !== null)
  if (twice.length) throw new ValidationError(twice)
  const drugs = await lineDrugs(db, input.counts, 'counts')
  await signed(db, user, input.pin)
  const before = await stockByDrug(db, input.counts.map((c) => c.drugId))
  const changed: { drugId: string; drug: string; detail: string; unit: string; from: number; to: number }[] = []
  const unchanged: { drugId: string; drug: string; detail: string; unit: string; stock: number }[] = []
  for (const [i, c] of input.counts.entries()) {
    const d = drugs[i]!
    const from = before.get(c.drugId) ?? 0
    if (from === c.actual) unchanged.push({ drugId: c.drugId, drug: d.name, detail: d.detail, unit: d.unit, stock: c.actual })
    else changed.push({ drugId: c.drugId, drug: d.name, detail: d.detail, unit: d.unit, from, to: c.actual })
  }
  const reasonOf = (drugId: string) => input.counts.find((x) => x.drugId === drugId)!.reason
  await insertMovements(db, user, changed.map((c) => ({ drugId: c.drugId, kind: 'adjust', quantity: c.to - c.from, fields: { reason: reasonOf(c.drugId) } })), now)
  for (const c of changed) await audit(db, { userId: user.id, action: 'adjust', object: 'drug', objectId: c.drugId, data: { from: c.from, to: c.to, reason: reasonOf(c.drugId) } }, now)
  return { message: t('stock.adjust.recounted', { changed: changed.length, unchanged: unchanged.length }), changed, unchanged }
}

/**
 * After counting one drug on the shelf: a recount of one, refused when it matches the books.
 * @throws AppError 404, 422 `no_change` when the count matches the books, 401 `invalid_pin`
 */
export async function adjust(db: Db, user: StockActor, input: Count & { pin?: string }, now = new Date()) {
  const d = await activeDrug(db, input.drugId)
  if (await stockOf(db, d.id) === input.actual) throw new AppError(422, 'no_change', t('stock.adjust.alreadyCounted', { stock: input.actual, unit: unitText(d.unit) }), 'actual')
  const { pin, ...count } = input
  await recount(db, user, { counts: [count], pin }, now)
  return { message: t('stock.adjust.done', { drug: d.name, stock: input.actual, unit: unitText(d.unit) }) }
}

/**
 * Take a drug off the ward's list (archived: true) or bring it back (false). Refused while any is
 * on the shelf: recount or use it up first. Its history, journal lines and reports stay.
 * @throws AppError 409 `drug_in_stock`
 */
export async function setDrugArchived(db: Db, user: StockActor, id: string, archived: boolean, now = new Date()) {
  const d = await db.selectFrom('drugs').select(['id', 'name', 'unit']).where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const left = await stockOf(db, d.id)
  if (archived && left !== 0) throw new AppError(409, 'drug_in_stock', t('stock.archive.inStock', { drug: d.name, amount: quantityText(left, d.unit) }))
  await db.updateTable('drugs').set({ active: archived ? 0 : 1 }).where('id', '=', d.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'drug', objectId: d.id, data: { name: d.name } }, now)
  return { message: t(archived ? 'stock.archive.done' : 'stock.archive.restored', { drug: d.name }) }
}

/**
 * The shelf as it is when the ward starts: one movement per batch, for a drug with no history.
 * @throws AppError 409 `has_history` once anything is recorded for the drug
 */
export async function setOpeningStock(db: Db, user: StockActor, input: { drugId: string; batches: { quantity: number; expiresOn: string | null; batch: string | null }[] }, now = new Date()) {
  const d = await activeDrug(db, input.drugId)
  const any = await db.selectFrom('stock_movements').select('id').where('drug_id', '=', d.id).executeTakeFirst()
  if (any) throw new AppError(409, 'has_history', t('stock.opening.hasHistory', { drug: d.name }), 'drugId')
  await insertMovements(db, user, input.batches.map((b) => ({ drugId: d.id, kind: 'opening', quantity: b.quantity, batch: b.batch, expiresOn: b.expiresOn })), now)
  const total = balance(input.batches)
  await audit(db, { userId: user.id, action: 'opening', object: 'drug', objectId: d.id, data: { quantity: total, batches: input.batches } }, now)
  return { message: t('stock.opening.done', { drug: d.name, amount: quantityText(total, d.unit) }) }
}

type DrugInput = { name: string; unit: string; minStock: number; fields: Record<string, unknown>; allowSimilar?: boolean | undefined }

/**
 * The ward's drugs a typed, dictated or photographed name may mean, best first (see
 * shared/utils/drugMatch): same, other_strength (the same name, another strength), similar.
 * Archived drugs are included, so one is restored rather than added again.
 */
export async function findDrugs(db: Db, query: { name: string; detail?: string | null }, limit = 8): Promise<DrugCandidate[]> {
  const [rows, defs, stock] = await Promise.all([
    db.selectFrom('drugs').select(['id', 'name', 'unit', 'fields', 'active']).execute(),
    listFieldDefs(db, 'drug'),
    stockByDrug(db),
  ])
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
export async function createDrug(db: Db, user: StockActor, input: DrugInput, now = new Date()) {
  const id = newId('drug')
  const { json: fields, ignored } = await checkFields(db, 'drug', input.fields)
  const similar = await checkNotDuplicate(db, input.name, fields, input.allowSimilar)
  await db.insertInto('drugs').values({ id, name: input.name, unit: input.unit, min_stock: input.minStock, controlled: 0, active: 1, fields }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'drug', objectId: id, data: { name: input.name } }, now)
  return { id, message: t('stock.editor.created', { name: input.name }), ignored, similar }
}

/**
 * Change a drug: only what the patch sends; of its fields, only the keys sent.
 * @returns the name, unit, minimum and fields as saved, and `ignored`
 * @throws AppError 404, ValidationError 422 `similar_drug` for a new name or strength the ward has already
 */
export async function updateDrug(db: Db, user: StockActor, id: string, patch: z.input<typeof drugPatch>, now = new Date()) {
  const d = await db.selectFrom('drugs').selectAll().where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const input = applyPatch(drugInput, { name: d.name, unit: d.unit, minStock: d.min_stock, fields: {} }, patch)
  const { json: fields, values, ignored } = await checkFields(db, 'drug', input.fields, readFields(d.fields), { only: new Set(Object.keys(input.fields)) })
  if (input.name !== d.name || fields !== d.fields) await checkNotDuplicate(db, input.name, fields, patch.allowSimilar, d.id)
  await db.updateTable('drugs').set({ name: input.name, unit: input.unit, min_stock: input.minStock, fields }).where('id', '=', d.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'drug', objectId: d.id, data: { name: input.name } }, now)
  return { message: t('stock.editor.saved'), name: input.name, unit: input.unit, minStock: input.minStock, fields: values, ignored }
}
