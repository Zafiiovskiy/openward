import { sql } from 'kysely'
import { newId, type AdministrationId, type AdmissionId, type BedId, type DrugId, type UserId } from '#shared/ids'
import { t } from '#shared/i18n'
import { CORRECTION_WINDOW_MS, EARLIEST_BEHIND_MS, LATEST_AHEAD_MS } from '#shared/schemas/administrations'
import { CORRECTION_REASON_LABEL } from '#shared/schemas/stock'
import type { CurrentUser } from '#shared/types/auth'
import type { JournalRow, WriteOffOptions } from '#shared/types/administrations'
import { bedCode } from '#shared/utils/beds'
import { dayRange, givenAtFrom } from '#shared/utils/dates'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { requirePin } from './pins'
import { AppError, forbidden, notFound } from './errors'
import { drugDetail, listFieldDefs } from './fields'
import { insertMovements, stockByDrug, stockOf } from './ledger'

/** What the write-off dialog offers: every active drug with its stock, and this stay's recent drugs. */
export async function writeOffOptions(db: Db, { admissionId }: { admissionId: string }): Promise<WriteOffOptions> {
  const [drugs, stock, recentRows, defs] = await Promise.all([
    db.selectFrom('drugs').select(['id', 'name', 'fields', 'unit']).where('active', '=', 1).orderBy('name').execute(),
    stockByDrug(db),
    db.selectFrom('administrations').select('drug_id')
      .select((eb) => eb.fn.max('given_at').as('last'))
      .where('admission_id', '=', admissionId as AdmissionId)
      .groupBy('drug_id').orderBy('last', 'desc').limit(6).execute(),
    listFieldDefs(db, 'drug'),
  ])
  return {
    drugs: drugs.map((d) => ({ id: d.id, name: d.name, detail: drugDetail(defs, d.fields), unit: d.unit, stock: stock.get(d.id) ?? 0 })),
    recent: recentRows.map((r) => r.drug_id),
  }
}

/** A dose given: to which stay, of which drug, how much, when (ISO). */
export type DoseInput = { admissionId: string; drugId: string; quantity: number; givenAt: string }
/** A dose `checkDose` accepted, with its stay and drug. */
export type CheckedDose = { admission: { id: AdmissionId; bed_id: string; patient_id: string; last_name: string; first_name: string }; drug: { id: DrugId; name: string; unit: string }; given: Date; quantity: number }

/**
 * A dose may be journaled: given within the last 72 hours (not ahead), to a stay still open, of a drug on the list.
 * @param path where in the input the dose is (`lines.0.`), for the error's field
 * @throws AppError 422 `given_in_future`, `given_too_long_ago`; 404; 409 `not_admitted`, `drug_archived`
 */
export async function checkDose(db: Db, input: DoseInput, now: Date, path = ''): Promise<CheckedDose> {
  const given = new Date(input.givenAt)
  if (given.getTime() > now.getTime() + LATEST_AHEAD_MS) throw new AppError(422, 'given_in_future', t('ward.writeOff.givenInFuture'), `${path}givenAt`)
  if (given.getTime() < now.getTime() - EARLIEST_BEHIND_MS) throw new AppError(422, 'given_too_long_ago', t('ward.writeOff.givenTooLongAgo'), `${path}givenAt`)
  const admission = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.bed_id', 'admissions.patient_id', 'admissions.discharged_at', 'patients.last_name', 'patients.first_name'])
    .where('admissions.id', '=', input.admissionId as AdmissionId).executeTakeFirst()
  if (!admission) throw notFound({ message: t('ward.drafts.noStay', { id: input.admissionId }), field: `${path}admissionId` })
  if (admission.discharged_at) throw new AppError(409, 'not_admitted', t('ward.writeOff.notAdmitted'), `${path}admissionId`)
  const drug = await db.selectFrom('drugs').select(['id', 'name', 'unit', 'active']).where('id', '=', input.drugId as DrugId).executeTakeFirst()
  if (!drug) throw notFound({ message: t('ward.drafts.noDrug', { id: input.drugId }), field: `${path}drugId` })
  if (drug.active !== 1) throw new AppError(409, 'drug_archived', t('ward.drafts.drugArchived', { drug: drug.name }), `${path}drugId`)
  return { admission, drug, given, quantity: input.quantity }
}

/** A journal line to write; `corrects` names the line it replaces and what that line said. */
type JournalLine = {
  admissionId: AdmissionId
  bedId: string
  drugId: DrugId
  quantity: number
  givenAt: string
  givenBy: string
  corrects?: { id: AdministrationId; quantity: number; reason: string }
}

/**
 * A journal line and its stock movement, recorded by `actor`: a dose takes its quantity off the
 * shelf; a correction moves the difference from the line it corrects. Pass the transaction.
 */
async function writeJournalLine(trx: Db, actor: Pick<CurrentUser, 'id'>, line: JournalLine, now: Date): Promise<AdministrationId> {
  const id = newId('administration')
  await trx.insertInto('administrations').values({
    id, admission_id: line.admissionId, bed_id: line.bedId as BedId, drug_id: line.drugId, quantity: line.quantity,
    given_at: line.givenAt, recorded_at: now.toISOString(), given_by: line.givenBy as UserId, recorded_by: actor.id as UserId,
    witness_id: null, corrects_id: line.corrects?.id ?? null, reason: line.corrects?.reason ?? null, fields: '{}',
  }).execute()
  await insertMovements(trx, actor, [{
    drugId: line.drugId, kind: line.corrects ? 'correction' : 'administer', quantity: (line.corrects?.quantity ?? 0) - line.quantity, administrationId: id,
  }], now)
  return id
}

/**
 * A checked dose as a journal line in the signer's name (they gave it). Pass the transaction.
 * @returns the journal line's id
 */
export const writeDose = (trx: Db, user: Pick<CurrentUser, 'id'>, d: CheckedDose, now: Date): Promise<AdministrationId> =>
  writeJournalLine(trx, user, { admissionId: d.admission.id, bedId: d.admission.bed_id, drugId: d.drug.id, quantity: d.quantity, givenAt: d.given.toISOString(), givenBy: user.id }, now)

/**
 * The nurse's PIN: every journal line is signed by the person who gave the dose.
 * @throws AppError 401 `invalid_pin`, 429 `too_many_attempts`
 */
export async function signedByNurse(db: Db, user: Pick<CurrentUser, 'id'>, pin: string) {
  await requirePin(db, user.id as UserId, pin)
}

/**
 * One line of the journal: the drug given to a patient on a bed, signed with the
 * nurse's PIN. Writes the administration and its stock movement in one transaction.
 * @param user the nurse who gave the dose and signs it
 * @param input.givenAt the instant given, or `givenTime` ("HH:MM"): today, or last night when later than now (`givenAtFrom`)
 * @param now the clock: a dose may be given up to 72 hours before it
 * @returns `{ id, stock, message }`: the drug's stock after it; the message names the patient
 * @throws AppError 422 `given_in_future`, 422 `given_too_long_ago`, 409 `not_admitted`, 409 `drug_archived`, 401 `invalid_pin`, 429 `too_many_attempts`
 */
export async function recordWriteOff(
  db: Db,
  user: Pick<CurrentUser, 'id' | 'via'>,
  input: Omit<DoseInput, 'givenAt'> & { givenAt?: string | undefined; givenTime?: string | undefined; pin: string },
  now = new Date(),
) {
  if (!input.givenAt && !input.givenTime) throw new AppError(422, 'given_at_required', t('ward.writeOff.givenAtRequired'), 'givenAt')
  const givenAt = input.givenAt ?? givenAtFrom(input.givenTime!, now, LATEST_AHEAD_MS).toISOString()
  const dose = await checkDose(db, { ...input, givenAt }, now)
  await signedByNurse(db, user, input.pin)
  const id = await db.transaction().execute((trx) => writeDose(trx as unknown as Db, user, dose, now))
  await audit(db, { userId: user.id, action: 'create', object: 'administration', objectId: id, data: { drug: dose.drug.id, quantity: input.quantity } }, now)
  const stock = await stockOf(db, dose.drug.id)
  const patient = shortName(dose.admission.last_name, dose.admission.first_name)
  return { id, stock, message: t('ward.writeOff.done', { amount: quantityText(input.quantity, dose.drug.unit), drug: dose.drug.name, patient }) }
}

/** Who reads the journal: whether they may correct a line depends on who they are. */
export type JournalViewer = Pick<CurrentUser, 'id' | 'permissions'> & { via?: CurrentUser['via'] }

/**
 * Whether `viewer` may correct a line: a person signing with a PIN (never a key) who writes off,
 * on their own line within a day of recording it, or on anyone's with `administrations.correct`.
 * @param line who gave it and when it was recorded
 */
export function mayCorrect(viewer: JournalViewer, line: { givenBy: string; recordedAt: string }, now: Date): boolean {
  if (viewer.via || !viewer.permissions.includes('administrations.write')) return false
  if (viewer.permissions.includes('administrations.correct')) return true
  return line.givenBy === viewer.id && now.getTime() - Date.parse(line.recordedAt) < CORRECTION_WINDOW_MS
}

/** Newest first, each correction right under the line it corrects, as in the paper journal. */
function correctionsUnderLines(rows: JournalRow[]): JournalRow[] {
  const byOriginal = new Map(rows.filter((r) => r.correctsId).map((r) => [r.correctsId!, r]))
  const out: JournalRow[] = []
  for (const r of rows.filter((x) => !x.correctsId)) {
    out.push(r)
    for (let next = byOriginal.get(r.id); next; next = byOriginal.get(next.id)) out.push(next)
  }
  const placed = new Set(out)
  return [...out, ...rows.filter((r) => !placed.has(r))]
}

/**
 * The journal for one day in the paper journal's columns: newest first, each correction under the
 * line it corrects, and on each line whether `viewer` may correct it (`canCorrect`).
 * @param date a local day, YYYY-MM-DD
 * @param now the clock for the day-long window on one's own lines
 */
export async function journalForDay(db: Db, viewer: JournalViewer, date: string, now = new Date()): Promise<JournalRow[]> {
  const [from, to] = dayRange(date)
  const defs = await listFieldDefs(db, 'drug')
  const rows = await db.selectFrom('administrations as a')
    .innerJoin('admissions', 'admissions.id', 'a.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('beds', 'beds.id', 'a.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .innerJoin('drugs', 'drugs.id', 'a.drug_id')
    .innerJoin('users', 'users.id', 'a.given_by')
    .leftJoin('administrations as orig', 'orig.id', 'a.corrects_id')
    .leftJoin('administrations as fix', 'fix.corrects_id', 'a.id')
    .select([
      'a.id', 'a.given_at', 'a.recorded_at', 'a.quantity', 'a.corrects_id', 'a.reason', 'a.given_by',
      'orig.recorded_at as origRecorded', 'orig.quantity as origQuantity', 'fix.recorded_at as fixedAt',
      'patients.last_name', 'patients.first_name', 'patients.history_no',
      'rooms.name as room', 'beds.number as bedNumber',
      'drugs.name as drug', 'drugs.fields as drugFields', 'drugs.unit',
      'users.name as signer',
    ])
    .where('a.given_at', '>=', from).where('a.given_at', '<', to)
    .orderBy('a.given_at', 'desc').orderBy(sql`a.rowid`, 'desc')
    .execute()
  return correctionsUnderLines(rows.map((r) => ({
    id: r.id, givenAt: r.given_at, recordedAt: r.recorded_at,
    patientName: fullName(r.last_name, r.first_name), patientShort: shortName(r.last_name, r.first_name), historyNo: r.history_no,
    bed: bedCode(r.room, r.bedNumber),
    drug: r.drug, drugDetail: drugDetail(defs, r.drugFields),
    quantity: r.quantity, unit: r.unit, signedBy: r.signer, givenById: r.given_by, correctsId: r.corrects_id, reason: r.reason,
    original: r.corrects_id && r.origRecorded ? { recordedAt: r.origRecorded, quantity: r.origQuantity ?? 0 } : null,
    correctedAt: r.fixedAt ?? null,
    canCorrect: !r.fixedAt && mayCorrect(viewer, { givenBy: r.given_by, recordedAt: r.recorded_at }, now),
  })))
}

/**
 * Correct a journal line. The original stays as it was (the journal is append-only); the
 * correction is a new line pointing to it, with the right quantity and a reason, and the
 * difference goes back to (or out of) stock. One may correct one's own lines within a day;
 * anyone else's, or older ones, need `administrations.correct`.
 * @param id the journal line corrected
 * @param input.quantity the right quantity; 0 cancels the line
 * @returns `{ id, message }`: the correction's id
 * @throws AppError 404, 409 `already_corrected`, 403 `forbidden`, 422 `no_change`, 401 `invalid_pin`
 */
export async function correctAdministration(
  db: Db,
  user: Pick<CurrentUser, 'id' | 'via' | 'permissions'>,
  id: string,
  input: { quantity: number; reason: keyof typeof CORRECTION_REASON_LABEL; note: string | null; pin: string },
  now = new Date(),
) {
  const original = await db.selectFrom('administrations').innerJoin('drugs', 'drugs.id', 'administrations.drug_id')
    .select(['administrations.id', 'administrations.admission_id', 'administrations.bed_id', 'administrations.drug_id', 'administrations.quantity',
      'administrations.given_at', 'administrations.recorded_at', 'administrations.given_by', 'drugs.unit', 'drugs.name'])
    .where('administrations.id', '=', id as AdministrationId).executeTakeFirst()
  if (!original) throw notFound(t('ward.nouns.record'))
  const already = await db.selectFrom('administrations').select('id').where('corrects_id', '=', original.id).executeTakeFirst()
  if (already) throw new AppError(409, 'already_corrected', t('ward.correct.alreadyCorrected'))
  if (!mayCorrect(user, { givenBy: original.given_by, recordedAt: original.recorded_at }, now)) throw forbidden({ message: t('ward.correct.notYours') })
  if (input.quantity === original.quantity) throw new AppError(422, 'no_change', t('ward.correct.noChange'), 'quantity')
  await requirePin(db, user.id as UserId, input.pin)

  const reason = `${CORRECTION_REASON_LABEL[input.reason]}${input.note ? `: ${input.note}` : ''}`
  const line: JournalLine = {
    admissionId: original.admission_id, bedId: original.bed_id, drugId: original.drug_id, quantity: input.quantity, givenAt: original.given_at,
    givenBy: original.given_by, corrects: { id: original.id, quantity: original.quantity, reason },
  }
  const fixId = await db.transaction().execute((trx) => writeJournalLine(trx as unknown as Db, user, line, now))
  await audit(db, { userId: user.id, action: 'correct', object: 'administration', objectId: original.id, data: { from: original.quantity, to: input.quantity, reason } }, now)
  const what = input.quantity === 0 ? t('ward.correct.cancelled') : t('ward.correct.instead', { quantity: quantityText(input.quantity, original.unit), original: original.quantity })
  return { id: fixId, message: t('ward.correct.done', { drug: original.name, what }) }
}
