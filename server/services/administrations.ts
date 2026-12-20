import { sql } from 'kysely'
import { newId, type AdministrationId, type AdmissionId, type DraftId, type DrugId, type UserId } from '#shared/ids'
import { t } from '#shared/i18n'
import { CLOCK_SKEW_MS, CORRECTION_WINDOW_MS, EARLIEST_BEHIND_MS, LATEST_AHEAD_MS } from '#shared/schemas/administrations'
import { CORRECTION_REASON_LABEL } from '#shared/schemas/stock'
import type { CurrentUser } from '#shared/types/auth'
import type { JournalRow, WriteOffDraft, WriteOffOptions } from '#shared/types/administrations'
import { permissionsFor, type Role } from '#shared/permissions'
import { bedCode, bedLabel } from '#shared/utils/beds'
import { dayRange } from '#shared/utils/dates'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { parsePermissions, requirePin } from './auth'
import { AppError, ValidationError, forbidden, notFound } from './errors'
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

type DoseInput = { admissionId: string; drugId: string; quantity: number; givenAt: string }
type CheckedDose = { admission: { id: AdmissionId; bed_id: string; patient_id: string }; drug: { id: DrugId; name: string; unit: string }; given: Date; quantity: number }

/** A dose may be journaled: given within the last 72 hours (not ahead), to a stay still open, of a drug on the list. */
async function checkDose(db: Db, input: DoseInput, now: Date, path = ''): Promise<CheckedDose> {
  const given = new Date(input.givenAt)
  if (given.getTime() > now.getTime() + LATEST_AHEAD_MS) throw new AppError(422, 'given_in_future', t('ward.writeOff.givenInFuture'), `${path}givenAt`)
  if (given.getTime() < now.getTime() - EARLIEST_BEHIND_MS) throw new AppError(422, 'given_too_long_ago', t('ward.writeOff.givenTooLongAgo'), `${path}givenAt`)
  const admission = await db.selectFrom('admissions').select(['id', 'bed_id', 'patient_id', 'discharged_at']).where('id', '=', input.admissionId as AdmissionId).executeTakeFirst()
  if (!admission) throw notFound({ message: t('ward.drafts.noStay', { id: input.admissionId }), field: `${path}admissionId` })
  if (admission.discharged_at) throw new AppError(409, 'not_admitted', t('ward.writeOff.notAdmitted'), `${path}admissionId`)
  const drug = await db.selectFrom('drugs').select(['id', 'name', 'unit', 'active']).where('id', '=', input.drugId as DrugId).executeTakeFirst()
  if (!drug) throw notFound({ message: t('ward.drafts.noDrug', { id: input.drugId }), field: `${path}drugId` })
  if (drug.active !== 1) throw new AppError(409, 'drug_archived', t('ward.drafts.drugArchived', { drug: drug.name }), `${path}drugId`)
  return { admission, drug, given, quantity: input.quantity }
}

/** The journal line and its stock movement, in the signer's name (they gave it). */
async function writeDose(trx: Db, user: CurrentUser, d: CheckedDose, now: Date): Promise<AdministrationId> {
  const id = newId('administration')
  const at = now.toISOString()
  await trx.insertInto('administrations').values({
    id, admission_id: d.admission.id, bed_id: d.admission.bed_id as never, drug_id: d.drug.id, quantity: d.quantity,
    given_at: d.given.toISOString(), recorded_at: at, given_by: user.id as UserId, recorded_by: user.id as UserId,
    witness_id: null, corrects_id: null, reason: null, fields: '{}',
  }).execute()
  await trx.insertInto('stock_movements').values({
    id: newId('movement'), drug_id: d.drug.id, kind: 'administer', quantity: -d.quantity, batch: null, expires_on: null,
    source: null, document: null, administration_id: id, user_id: user.id as UserId, created_at: at, fields: '{}',
  }).execute()
  return id
}

/** The nurse's PIN: every journal line is signed by the person who gave the dose. */
async function signedByNurse(db: Db, user: CurrentUser, pin: string) {
  await requirePin(db, user.id as UserId, pin)
}

/**
 * One line of the journal: the drug given to a patient on a bed, signed with the
 * nurse's PIN. Writes the administration and its stock movement in one transaction.
 * @param user the nurse who gave the dose and signs it
 * @param now the clock: a dose may be given up to 72 hours before it
 * @returns `{ id, stock, message }`: the drug's stock after it
 * @throws AppError 422 `given_in_future`, 422 `given_too_long_ago`, 409 `not_admitted`, 409 `drug_archived`, 401 `invalid_pin`, 429 `too_many_attempts`
 */
export async function recordWriteOff(db: Db, user: CurrentUser, input: DoseInput & { pin: string }, now = new Date()) {
  const dose = await checkDose(db, input, now)
  await signedByNurse(db, user, input.pin)
  const id = await db.transaction().execute((trx) => writeDose(trx as unknown as Db, user, dose, now))
  await audit(db, { userId: user.id, action: 'create', object: 'administration', objectId: id, data: { drug: dose.drug.id, quantity: input.quantity } })
  const stock = (await stockByDrug(db)).get(dose.drug.id) ?? 0
  return { id, stock, message: t('ward.writeOff.done', { amount: quantityText(input.quantity, dose.drug.unit), drug: dose.drug.name }) }
}

/* ---------- drafts: prepared by an agent or a person, signed by the nurse who gave the dose ---------- */

type DraftLine = DoseInput & { givenBy?: string | null | undefined; note?: string | null | undefined }

/**
 * Write down doses already given, for the nurse who gave them to sign (from a dictated or
 * photographed list; an agent through its key). Each is checked now as a journal line would be,
 * so what reaches «На підпис» can be signed. givenBy names the nurse (only they can sign it);
 * left out, whoever signs it gave it. All lines or none.
 * @param user who prepares them (a person, or a key's person)
 * @returns `{ ids, drafts, message }`: the drafts in the order of the lines
 * @throws ValidationError 422 with every line's problems: those of a journal line, `not_a_nurse`, `duplicate_dose` (the same stay, drug and quantity within a minute, waiting, journaled or earlier in the list)
 */
export async function prepareWriteOffs(db: Db, user: CurrentUser, input: { lines: DraftLine[] }, now = new Date()) {
  const errors: { field: string | null; code: string; message: string }[] = []
  const signers = new Set((await listSigners(db)).map((s) => s.id))
  const people = new Set((await db.selectFrom('users').select('id').execute()).map((u) => u.id as string))
  const same = (a: { admissionId: string; drugId: string; quantity: number; givenAt: string }, b: typeof a) =>
    a.admissionId === b.admissionId && a.drugId === b.drugId && a.quantity === b.quantity && Math.abs(Date.parse(a.givenAt) - Date.parse(b.givenAt)) < CLOCK_SKEW_MS
  // A dose written down twice (a list sent again, a retry) would be signed twice: refused.
  const waiting = (await listDrafts(db)).map((d) => ({ ...d, where: 'draft' as const }))
  const journaled = (await db.selectFrom('administrations').select(['admission_id', 'drug_id', 'quantity', 'given_at'])
    .where('given_at', '>=', new Date(now.getTime() - EARLIEST_BEHIND_MS - CLOCK_SKEW_MS).toISOString()).where('corrects_id', 'is', null).execute())
    .map((r) => ({ admissionId: r.admission_id as string, drugId: r.drug_id as string, quantity: r.quantity, givenAt: r.given_at, where: 'journal' as const }))
  for (const [i, l] of input.lines.entries()) {
    try { await checkDose(db, l, now, `lines.${i}.`) } catch (e) { if (e instanceof AppError) errors.push({ field: e.field ?? null, code: e.code, message: e.message }); else throw e }
    if (l.givenBy && !people.has(l.givenBy)) errors.push({ field: `lines.${i}.givenBy`, code: 'not_found', message: t('ward.drafts.unknownPerson', { id: l.givenBy }) })
    else if (l.givenBy && !signers.has(l.givenBy)) errors.push({ field: `lines.${i}.givenBy`, code: 'not_a_nurse', message: t('ward.drafts.notANurse') })
    const earlier = [...waiting, ...journaled].find((x) => same(x, l)) ?? (input.lines.slice(0, i).some((x) => same(x, l)) ? { where: 'list' as const } : undefined)
    if (earlier) errors.push({ field: `lines.${i}`, code: 'duplicate_dose', message: t(`ward.drafts.duplicate.${earlier.where}`) })
  }
  if (errors.length) throw new ValidationError(errors)
  const at = now.toISOString()
  const ids = input.lines.map(() => newId('draft'))
  await db.insertInto('writeoff_drafts').values(input.lines.map((l, i) => ({
    id: ids[i]!, admission_id: l.admissionId as AdmissionId, drug_id: l.drugId as DrugId, quantity: l.quantity, given_at: new Date(l.givenAt).toISOString(),
    given_by: (l.givenBy ?? null) as UserId | null, note: l.note ?? null, created_by: user.id as UserId, created_via: user.via?.keyName ?? null, created_at: at,
    administration_id: null, signed_at: null, discarded_at: null, discarded_by: null,
  }))).execute()
  await audit(db, { userId: user.id, action: 'prepare', object: 'administration', objectId: ids[0]!, data: { count: ids.length } })
  // In the order the lines came, like ids.
  const made = await listDrafts(db)
  return { ids: ids as string[], drafts: (ids as string[]).map((id) => made.find((d) => d.id === id)!), message: t('ward.drafts.prepared', { count: ids.length }) }
}

/** Who can sign write-offs (the nurse who gave a dose names it in a draft): active people with administrations.write. */
export async function listSigners(db: Db) {
  const rows = await db.selectFrom('users').select(['id', 'name', 'role', 'extra_permissions']).where('active', '=', 1).orderBy('name').execute()
  return rows.filter((u) => permissionsFor(u.role as Role, parsePermissions(u.extra_permissions)).includes('administrations.write'))
    .map((u) => ({ id: u.id as string, name: u.name, role: u.role }))
}

/**
 * Drafts waiting to be signed, oldest dose first.
 * @param forUser only the drafts this nurse may sign: theirs and those naming nobody
 */
export async function listDrafts(db: Db, forUser?: string): Promise<WriteOffDraft[]> {
  const defs = await listFieldDefs(db, 'drug')
  let q = db.selectFrom('writeoff_drafts as w')
    .innerJoin('admissions', 'admissions.id', 'w.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('beds', 'beds.id', 'admissions.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .innerJoin('drugs', 'drugs.id', 'w.drug_id')
    .innerJoin('users as maker', 'maker.id', 'w.created_by')
    .leftJoin('users as giver', 'giver.id', 'w.given_by')
    .select(['w.id', 'w.admission_id', 'w.drug_id', 'w.quantity', 'w.given_at', 'w.given_by', 'w.note', 'w.created_at', 'w.created_via',
      'patients.last_name', 'patients.first_name', 'patients.history_no', 'rooms.name as room', 'beds.number as bedNumber',
      'drugs.name as drug', 'drugs.unit', 'drugs.fields as drugFields', 'maker.name as maker', 'giver.name as giver', 'admissions.discharged_at'])
    .where('w.signed_at', 'is', null).where('w.discarded_at', 'is', null)
  if (forUser) q = q.where((eb) => eb.or([eb('w.given_by', 'is', null), eb('w.given_by', '=', forUser as UserId)]))
  const rows = await q.orderBy('w.given_at').execute()
  const now = Date.now()
  return rows.map((r) => ({
    id: r.id, admissionId: r.admission_id, drugId: r.drug_id, quantity: r.quantity, givenAt: r.given_at, note: r.note,
    patient: shortName(r.last_name, r.first_name), historyNo: r.history_no, bed: bedLabel(r.room, r.bedNumber),
    drug: r.drug, detail: drugDetail(defs, r.drugFields), unit: r.unit,
    givenBy: r.given_by, givenByName: r.giver, preparedBy: r.maker, preparedVia: r.created_via, preparedAt: r.created_at,
    // Past the 72 hours a dose can still be journaled, or the stay has ended: it can only be discarded.
    stale: Date.parse(r.given_at) < now - EARLIEST_BEHIND_MS || r.discharged_at !== null,
  }))
}

/**
 * Sign drafts with the nurse's PIN: each becomes a journal line in their name, in one go. A draft
 * naming another nurse, past 72 hours, or for a stay that ended is refused, and nothing is signed.
 * @param user the nurse who signs: each line is in their name
 * @returns `{ administrationIds, message }`
 * @throws ValidationError 422 (`not_found`, `not_yours`), the dose checks of `recordWriteOff`, 401 `invalid_pin`
 */
export async function signDrafts(db: Db, user: CurrentUser, input: { ids: string[]; pin: string }, now = new Date()) {
  const open = await listDrafts(db)
  const errors: { field: string | null; code: string; message: string }[] = []
  const drafts = input.ids.map((id, i) => {
    const d = open.find((x) => x.id === id)
    if (!d) errors.push({ field: `ids.${i}`, code: 'not_found', message: t('ward.drafts.gone') })
    else if (d.givenBy && d.givenBy !== user.id) errors.push({ field: `ids.${i}`, code: 'not_yours', message: t('ward.drafts.notYours', { nurse: d.givenByName ?? '' }) })
    return d
  })
  if (errors.length) throw new ValidationError(errors)
  const checked = await Promise.all(drafts.map((d, i) => checkDose(db, { admissionId: d!.admissionId, drugId: d!.drugId, quantity: d!.quantity, givenAt: d!.givenAt }, now, `ids.${i}.`)))
  await signedByNurse(db, user, input.pin)
  const at = now.toISOString()
  const done = await db.transaction().execute(async (trx) => {
    const out: string[] = []
    for (const [i, d] of drafts.entries()) {
      const id = await writeDose(trx as unknown as Db, user, checked[i]!, now)
      await trx.updateTable('writeoff_drafts').set({ administration_id: id, signed_at: at }).where('id', '=', d!.id as DraftId).execute()
      out.push(id)
    }
    return out
  })
  for (const [i, id] of done.entries()) await audit(db, { userId: user.id, action: 'create', object: 'administration', objectId: id, data: { drug: checked[i]!.drug.id, quantity: checked[i]!.quantity, draft: drafts[i]!.id } })
  return { administrationIds: done, message: t('ward.drafts.signed', { count: done.length }) }
}

/**
 * Discard drafts that are wrong or not to be signed; nothing reaches the journal.
 * @throws ValidationError 422 `not_found` for a draft already signed, discarded or unknown
 */
export async function discardDrafts(db: Db, user: CurrentUser, input: { ids: string[] }) {
  const open = new Set((await listDrafts(db)).map((d) => d.id))
  const missing = input.ids.map((id, i) => (open.has(id) ? null : { field: `ids.${i}`, code: 'not_found', message: t('ward.drafts.gone') })).filter((e) => e !== null)
  if (missing.length) throw new ValidationError(missing)
  await db.updateTable('writeoff_drafts').set({ discarded_at: new Date().toISOString(), discarded_by: user.id as UserId }).where('id', 'in', input.ids as DraftId[]).execute()
  await audit(db, { userId: user.id, action: 'discard', object: 'administration', objectId: input.ids[0]!, data: { count: input.ids.length } })
  return { message: t('ward.drafts.discarded', { count: input.ids.length }) }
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
  return rows.map((r) => ({
    id: r.id, givenAt: r.given_at, recordedAt: r.recorded_at,
    patientName: fullName(r.last_name, r.first_name), patientShort: shortName(r.last_name, r.first_name), historyNo: r.history_no,
    bed: bedCode(r.room, r.bedNumber),
    drug: r.drug, drugDetail: drugDetail(defs, r.drugFields),
    quantity: r.quantity, unit: r.unit, signedBy: r.signer, givenById: r.given_by, correctsId: r.corrects_id, reason: r.reason,
    original: r.corrects_id && r.origRecorded ? { recordedAt: r.origRecorded, quantity: r.origQuantity ?? 0 } : null,
    correctedAt: r.fixedAt ?? null,
  }))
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
  user: CurrentUser,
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
  const own = original.given_by === user.id && now.getTime() - Date.parse(original.recorded_at) < CORRECTION_WINDOW_MS
  if (!own && !user.permissions.includes('administrations.correct')) {
    throw forbidden({ message: t('ward.correct.notYours') })
  }
  if (input.quantity === original.quantity) throw new AppError(422, 'no_change', t('ward.correct.noChange'), 'quantity')
  await requirePin(db, user.id as UserId, input.pin)

  const reason = `${CORRECTION_REASON_LABEL[input.reason]}${input.note ? `: ${input.note}` : ''}`
  const newId_ = newId('administration')
  const at = now.toISOString()
  await db.transaction().execute(async (trx) => {
    await trx.insertInto('administrations').values({
      id: newId_, admission_id: original.admission_id, bed_id: original.bed_id, drug_id: original.drug_id, quantity: input.quantity,
      given_at: original.given_at, recorded_at: at, given_by: original.given_by, recorded_by: user.id as UserId,
      witness_id: null, corrects_id: original.id, reason, fields: '{}',
    }).execute()
    await trx.insertInto('stock_movements').values({
      id: newId('movement'), drug_id: original.drug_id, kind: 'correction', quantity: original.quantity - input.quantity, batch: null, expires_on: null,
      source: null, document: null, administration_id: newId_, user_id: user.id as UserId, created_at: at, fields: '{}',
    }).execute()
  })
  await audit(db, { userId: user.id, action: 'correct', object: 'administration', objectId: original.id, data: { from: original.quantity, to: input.quantity, reason } })
  const what = input.quantity === 0 ? t('ward.correct.cancelled') : t('ward.correct.instead', { quantity: quantityText(input.quantity, original.unit), original: original.quantity })
  return { id: newId_, message: t('ward.correct.done', { drug: original.name, what }) }
}
