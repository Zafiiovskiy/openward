import type { FieldValues } from '#shared/fields/types'
import type { z } from 'zod'
import { sql } from 'kysely'
import { intlLocale, t } from '#shared/i18n'
import { newId, type DrugId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { SOURCE_LABEL, drugInput, type Source, type drugPatch } from '#shared/schemas/stock'
import type { Batch, DrugDetail, MovementRow, StockRow, StockState } from '#shared/types/stock'
import { bedCode } from '#shared/utils/beds'
import { localDate } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import { quantityText, unitText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { verifyPin } from './auth'
import { AppError, applyPatch, notFound } from './errors'
import { checkFields, drugDetail, listFieldDefs, readFields } from './fields'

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
    if (m.kind === 'receive' || m.kind === 'opening') {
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

/** The stock page: every active drug with what is left, how fast it goes and what expires first. */
export async function listStock(db: Db, now = new Date()): Promise<StockRow[]> {
  const [drugs, moves, defs] = await Promise.all([
    db.selectFrom('drugs').selectAll().orderBy('name').execute(),
    ledger(db),
    listFieldDefs(db, 'drug'),
  ])
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString()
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

const monthRange = (month: string): [string, string] => {
  const [y = 0, m = 1] = month.split('-').map(Number)
  return [new Date(y, m - 1, 1).toISOString(), new Date(y, m, 1).toISOString()]
}
/** A delivery's source in the reader's language; an unknown stored value stays as written. */
const sourceText = (source: string | null) => {
  const key = SOURCE_LABEL[(source ?? 'other') as Source]
  return key ? t(key) : source ?? ''
}
const pad = (n: number) => String(n).padStart(2, '0')
/** Ukrainian writes 19.12, English 19/12. */
const sep = () => (intlLocale() === 'en-GB' ? '/' : '.')
const shortWhen = (iso: string) => { const d = new Date(iso); return `${pad(d.getDate())}${sep()}${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const monthYear = (ym: string | null) => (ym ? `${ym.slice(5, 7)}${sep()}${ym.slice(0, 4)}` : '')

/** One drug: its data, stock and batches, and every movement of one month with the running balance. */
export async function getDrug(db: Db, id: string, month = localDate().slice(0, 7)): Promise<DrugDetail> {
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
    const note = kind === 'receive' || kind === 'opening'
      ? [r.document && t('stock.movement.document', { document: r.document }), r.batch && t('stock.movement.batch', { batch: r.batch }), r.expires_on && t('stock.movement.until', { date: monthYear(r.expires_on) })].filter(Boolean).join(', ')
      : kind === 'correction'
        ? `${t('stock.movement.correction', { when: r.origRecorded ? shortWhen(r.origRecorded) : '', from: r.origQuantity ?? '?', to: (r.origQuantity ?? 0) - r.quantity, unit: unitText(d.unit) })}${r.reason ? `. ${r.reason}` : ''}`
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
      corrections: inMonth.filter((m) => m.kind === 'correction' || m.kind === 'adjust').length,
    },
  }
}

async function activeDrug(db: Db, id: string) {
  const d = await db.selectFrom('drugs').select(['id', 'name', 'unit']).where('id', '=', id as DrugId).where('active', '=', 1).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  return d
}
async function signed(db: Db, user: CurrentUser, pin: string) {
  if (!(await verifyPin(db, user.id as UserId, pin))) throw new AppError(401, 'invalid_pin', t('stock.errors.invalidPin'), 'pin')
}

/** A delivery onto the ward's shelf, signed with the receiver's PIN. */
export async function receive(db: Db, user: CurrentUser, input: { drugId: string; quantity: number; expiresOn: string; batch: string; document: string | null; source: Source; pin: string }) {
  const d = await activeDrug(db, input.drugId)
  await signed(db, user, input.pin)
  const id = newId('movement')
  await db.insertInto('stock_movements').values({
    id, drug_id: d.id, kind: 'receive', quantity: input.quantity, batch: input.batch, expires_on: input.expiresOn, source: input.source,
    document: input.document, administration_id: null, user_id: user.id as UserId, created_at: new Date().toISOString(), fields: '{}',
  }).execute()
  await audit(db, { userId: user.id, action: 'receive', object: 'drug', objectId: d.id, data: { quantity: input.quantity, batch: input.batch } })
  return { message: t('stock.receive.done', { amount: quantityText(input.quantity, d.unit), drug: d.name }) }
}

/** After counting the shelf: record the difference, with a reason, signed. */
export async function adjust(db: Db, user: CurrentUser, input: { drugId: string; actual: number; reason: string; pin: string }) {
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

/** The shelf as it is when the ward starts: one movement per batch, for a drug with no history. */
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

type DrugInput = { name: string; unit: string; minStock: number; fields: Record<string, unknown> }

export async function createDrug(db: Db, user: CurrentUser, input: DrugInput) {
  const id = newId('drug')
  const { json: fields, ignored } = await checkFields(db, 'drug', input.fields)
  await db.insertInto('drugs').values({ id, name: input.name, unit: input.unit, min_stock: input.minStock, controlled: 0, active: 1, fields }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'drug', objectId: id, data: { name: input.name } })
  return { id, message: t('stock.editor.created', { name: input.name }), ignored }
}

/** Change a drug: only what the patch sends; of its fields, only the keys sent. */
export async function updateDrug(db: Db, user: CurrentUser, id: string, patch: z.input<typeof drugPatch>) {
  const d = await db.selectFrom('drugs').selectAll().where('id', '=', id as DrugId).executeTakeFirst()
  if (!d) throw notFound(t('stock.nouns.drug'))
  const input = applyPatch(drugInput, { name: d.name, unit: d.unit, minStock: d.min_stock, fields: {} }, patch)
  const { json: fields, ignored } = await checkFields(db, 'drug', input.fields, readFields(d.fields), { only: new Set(Object.keys(input.fields)) })
  await db.updateTable('drugs').set({ name: input.name, unit: input.unit, min_stock: input.minStock, fields }).where('id', '=', d.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'drug', objectId: d.id, data: { name: input.name } })
  return { message: t('stock.editor.saved'), name: input.name, unit: input.unit, minStock: input.minStock, fields: JSON.parse(fields) as FieldValues, ignored }
}
