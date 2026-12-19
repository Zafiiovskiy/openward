import { sql } from 'kysely'
import { newId, type AdministrationId, type AdmissionId, type DrugId, type UserId } from '#shared/ids'
import { CORRECTION_REASON_LABEL } from '#shared/schemas/stock'
import type { CurrentUser } from '#shared/types/auth'
import type { JournalRow, WriteOffOptions } from '#shared/types/administrations'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { verifyPin, verifyWitness } from './auth'
import { AppError, notFound } from './errors'
import { drugDetail, listFieldDefs } from './fields'

/** Current ward stock of every drug: the sum of its ledger. */
export async function stockByDrug(db: Db): Promise<Map<string, number>> {
  const rows = await db.selectFrom('stock_movements')
    .select(['drug_id', (eb) => eb.fn.sum<number>('quantity').as('stock')])
    .groupBy('drug_id')
    .execute()
  return new Map(rows.map((r) => [r.drug_id, Number(r.stock)]))
}

/** What the write-off dialog offers: every active drug with its stock, and this stay's recent drugs. */
export async function writeOffOptions(db: Db, admissionId: string): Promise<WriteOffOptions> {
  const [drugs, stock, recentRows, defs] = await Promise.all([
    db.selectFrom('drugs').select(['id', 'name', 'fields', 'unit', 'controlled']).where('active', '=', 1).orderBy('name').execute(),
    stockByDrug(db),
    db.selectFrom('administrations').select('drug_id')
      .select((eb) => eb.fn.max('given_at').as('last'))
      .where('admission_id', '=', admissionId as AdmissionId)
      .groupBy('drug_id').orderBy('last', 'desc').limit(6).execute(),
    listFieldDefs(db, 'drug'),
  ])
  return {
    drugs: drugs.map((d) => ({ id: d.id, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit, controlled: d.controlled === 1, stock: stock.get(d.id) ?? 0 })),
    recent: recentRows.map((r) => r.drug_id),
  }
}

/** A dose may be recorded up to 72 hours late, and never more than 5 minutes ahead of now. */
const LATEST_AHEAD_MS = 5 * 60_000
const EARLIEST_BEHIND_MS = 72 * 60 * 60_000

/**
 * One line of the journal: the drug given to a patient on a bed, signed with the
 * nurse's PIN. Writes the administration and its stock movement in one transaction.
 */
export async function recordWriteOff(
  db: Db,
  user: CurrentUser,
  input: { admissionId: string; drugId: string; quantity: number; givenAt: string; pin: string; witnessId?: string | null; witnessPin?: string | null },
  now = new Date(),
) {
  const given = new Date(input.givenAt)
  if (given.getTime() > now.getTime() + LATEST_AHEAD_MS) throw new AppError(422, 'given_in_future', 'Час введення не може бути в майбутньому.', 'givenAt')
  if (given.getTime() < now.getTime() - EARLIEST_BEHIND_MS) throw new AppError(422, 'given_too_long_ago', 'Запис можна зробити не пізніше ніж через 72 години.', 'givenAt')

  const admission = await db.selectFrom('admissions').select(['id', 'bed_id', 'patient_id'])
    .where('id', '=', input.admissionId as AdmissionId).where('discharged_at', 'is', null).executeTakeFirst()
  if (!admission) throw new AppError(409, 'not_admitted', 'Пацієнт уже не на цьому ліжку. Оновіть сторінку.')
  const drug = await db.selectFrom('drugs').select(['id', 'name', 'unit', 'controlled']).where('id', '=', input.drugId as DrugId).where('active', '=', 1).executeTakeFirst()
  if (!drug) throw notFound('Препарат')
  if (!(await verifyPin(db, user.id as UserId, input.pin))) throw new AppError(401, 'invalid_pin', 'Неправильний PIN.', 'pin')
  const witnessId = drug.controlled === 1 ? await verifyWitness(db, user.id, { witnessId: input.witnessId ?? null, witnessPin: input.witnessPin ?? null }) : null

  const id = newId('administration')
  const at = now.toISOString()
  await db.transaction().execute(async (trx) => {
    await trx.insertInto('administrations').values({
      id, admission_id: admission.id, bed_id: admission.bed_id, drug_id: drug.id, quantity: input.quantity,
      given_at: given.toISOString(), recorded_at: at, given_by: user.id as UserId, recorded_by: user.id as UserId,
      witness_id: witnessId, corrects_id: null, reason: null, fields: '{}',
    }).execute()
    await trx.insertInto('stock_movements').values({
      id: newId('movement'), drug_id: drug.id, kind: 'administer', quantity: -input.quantity, batch: null, expires_on: null,
      source: null, document: null, administration_id: id, user_id: user.id as UserId, created_at: at, fields: '{}',
    }).execute()
  })
  await audit(db, { userId: user.id, action: 'create', object: 'administration', objectId: id, data: { drug: drug.id, quantity: input.quantity } })
  const stock = (await stockByDrug(db)).get(drug.id) ?? 0
  return { id, stock, message: `Списано ${quantityText(input.quantity, drug.unit)}: ${drug.name}` }
}

/** Local calendar day [start, end) as ISO instants, in the server's time zone (the hospital's). */
function dayRange(date: string): [string, string] {
  const start = new Date(`${date}T00:00:00`)
  const end = new Date(start)
  end.setDate(start.getDate() + 1)
  return [start.toISOString(), end.toISOString()]
}

/** The journal for one day, newest first, in the paper journal's columns. */
export async function journalForDay(db: Db, date: string): Promise<JournalRow[]> {
  const [from, to] = dayRange(date)
  const defs = await listFieldDefs(db, 'drug')
  const rows = await db.selectFrom('administrations as a')
    .innerJoin('admissions', 'admissions.id', 'a.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('beds', 'beds.id', 'a.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .innerJoin('drugs', 'drugs.id', 'a.drug_id')
    .innerJoin('users', 'users.id', 'a.given_by')
    .leftJoin('users as witness', 'witness.id', 'a.witness_id')
    .leftJoin('administrations as orig', 'orig.id', 'a.corrects_id')
    .leftJoin('administrations as fix', 'fix.corrects_id', 'a.id')
    .select([
      'a.id', 'a.given_at', 'a.recorded_at', 'a.quantity', 'a.corrects_id', 'a.reason', 'a.given_by',
      'witness.name as witnessName', 'orig.recorded_at as origRecorded', 'orig.quantity as origQuantity', 'fix.recorded_at as fixedAt',
      'patients.last_name', 'patients.first_name', 'patients.history_no',
      'rooms.name as room', 'beds.number as bedNumber',
      'drugs.name as drug', 'drugs.fields as drugFields', 'drugs.unit', 'drugs.controlled',
      'users.name as signer',
    ])
    .where('a.given_at', '>=', from).where('a.given_at', '<', to)
    .orderBy('a.given_at', 'desc').orderBy(sql`a.rowid`, 'desc')
    .execute()
  return rows.map((r) => ({
    id: r.id, givenAt: r.given_at, recordedAt: r.recorded_at,
    patientName: fullName(r.last_name, r.first_name), patientShort: shortName(r.last_name, r.first_name), historyNo: r.history_no,
    bed: `${r.room.split(' ').pop() ?? r.room}-${r.bedNumber}`,
    drug: r.drug, drugDetail: drugDetail(defs, r.drugFields), controlled: r.controlled === 1,
    quantity: r.quantity, unit: r.unit, signedBy: r.signer, givenById: r.given_by, correctsId: r.corrects_id, reason: r.reason,
    original: r.corrects_id && r.origRecorded ? { recordedAt: r.origRecorded, quantity: r.origQuantity ?? 0 } : null,
    correctedAt: r.fixedAt ?? null,
    witness: r.witnessName ?? null,
  }))
}

const DAY_MS = 24 * 60 * 60_000

/**
 * Correct a journal line. The original stays as it was (the journal is append-only); the
 * correction is a new line pointing to it, with the right quantity and a reason, and the
 * difference goes back to (or out of) stock. One may correct one's own lines within a day;
 * anyone else's, or older ones, need `administrations.correct`.
 */
export async function correctAdministration(
  db: Db,
  user: CurrentUser,
  id: string,
  input: { quantity: number; reason: keyof typeof CORRECTION_REASON_LABEL; note: string | null; pin: string; witnessId?: string | null; witnessPin?: string | null },
  now = new Date(),
) {
  const original = await db.selectFrom('administrations').innerJoin('drugs', 'drugs.id', 'administrations.drug_id')
    .select(['administrations.id', 'administrations.admission_id', 'administrations.bed_id', 'administrations.drug_id', 'administrations.quantity',
      'administrations.given_at', 'administrations.recorded_at', 'administrations.given_by', 'drugs.unit', 'drugs.name', 'drugs.controlled'])
    .where('administrations.id', '=', id as AdministrationId).executeTakeFirst()
  if (!original) throw notFound('Запис')
  const already = await db.selectFrom('administrations').select('id').where('corrects_id', '=', original.id).executeTakeFirst()
  if (already) throw new AppError(409, 'already_corrected', 'Цей запис уже виправлено. Виправте останнє виправлення.')
  const own = original.given_by === user.id && now.getTime() - Date.parse(original.recorded_at) < DAY_MS
  if (!own && !user.permissions.includes('administrations.correct')) {
    throw new AppError(403, 'forbidden', 'Свій запис можна виправити протягом доби. Інші записи виправляє старша медсестра.')
  }
  if (input.quantity === original.quantity) throw new AppError(422, 'no_change', 'Кількість така сама, як у записі.', 'quantity')
  if (!(await verifyPin(db, user.id as UserId, input.pin))) throw new AppError(401, 'invalid_pin', 'Неправильний PIN.', 'pin')
  const witnessId = original.controlled === 1 ? await verifyWitness(db, user.id, { witnessId: input.witnessId ?? null, witnessPin: input.witnessPin ?? null }) : null

  const reason = `${CORRECTION_REASON_LABEL[input.reason]}${input.note ? `: ${input.note}` : ''}`
  const newId_ = newId('administration')
  const at = now.toISOString()
  await db.transaction().execute(async (trx) => {
    await trx.insertInto('administrations').values({
      id: newId_, admission_id: original.admission_id, bed_id: original.bed_id, drug_id: original.drug_id, quantity: input.quantity,
      given_at: original.given_at, recorded_at: at, given_by: original.given_by, recorded_by: user.id as UserId,
      witness_id: witnessId, corrects_id: original.id, reason, fields: '{}',
    }).execute()
    await trx.insertInto('stock_movements').values({
      id: newId('movement'), drug_id: original.drug_id, kind: 'correction', quantity: original.quantity - input.quantity, batch: null, expires_on: null,
      source: null, document: null, administration_id: newId_, user_id: user.id as UserId, created_at: at, fields: '{}',
    }).execute()
  })
  await audit(db, { userId: user.id, action: 'correct', object: 'administration', objectId: original.id, data: { from: original.quantity, to: input.quantity, reason } })
  const what = input.quantity === 0 ? 'запис скасовано' : `${quantityText(input.quantity, original.unit)} замість ${original.quantity}`
  return { id: newId_, message: `Виправлено: ${original.name}, ${what}` }
}
