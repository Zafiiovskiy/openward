import { sql } from 'kysely'
import { newId, type AdmissionId, type PatientId, type UserId } from '#shared/ids'
import type { PatientAuditAction, PatientAuditData } from '#shared/types/audit'
import type { CurrentUser } from '#shared/types/auth'
import type { StayStatus } from '#shared/fields/types'
import type { HistoryLookup, KnownPatient, PatientDetail, PatientListRow, StayEvent, TransferOptions } from '#shared/types/patients'
import { t } from '#shared/i18n'
import { CLOCK_SKEW_MS } from '#shared/schemas/administrations'
import type { PatientStatus } from '#shared/schemas/patients'
import { FOUND, personScore, personText } from '#shared/utils/personMatch'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import { stayDays } from '#shared/utils/dates'
import type { Db } from '../db/client'
import { audit } from './audit'
import { bedRefs, plainRef, requireFreeBed, requireOpenBed } from './beds'
import { AppError, ValidationError, bedTaken, isUniqueViolation, notFound } from './errors'
import { checkFields, drugDetail, listFieldDefs, readFields, readableFields } from './fields'
import { describeEntry, fieldChanges, readPatientAudit, stayEvents } from './patientHistory'
import { brief, initialStatus, listStatuses } from './statuses'

/** An action on a patient in the action log, with the data its kind of entry carries. */
async function auditPatient<A extends PatientAuditAction>(db: Db, user: CurrentUser, patientId: string, action: A, data: PatientAuditData[A], now: Date) {
  await audit(db, { userId: user.id, action, object: 'patient', objectId: patientId, data: { ...data } }, now)
}

/** The bed of the patient's open stay, if they are on the ward. */
async function openStayOf(db: Db, patientId: PatientId) {
  return db.selectFrom('admissions').select('bed_id').where('patient_id', '=', patientId).where('discharged_at', 'is', null).executeTakeFirst()
}

async function openStay(db: Db, admissionId: string) {
  const stay = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.bed_id', 'admissions.patient_id', 'admissions.status_id', 'admissions.fields', 'admissions.admitted_at', 'patients.last_name', 'patients.first_name'])
    .where('admissions.id', '=', admissionId as AdmissionId).where('admissions.discharged_at', 'is', null).executeTakeFirst()
  if (!stay) throw new AppError(409, 'not_admitted', t('ward.status.stayEnded'))
  return stay
}

/* ---------- reading ---------- */

/** The patient field a clinic keeps the patronymic in, when it has one. */
const PATRONYMIC = 'patronymic'

/** "Павленко Назар Олегович": surname, first name and the patronymic field when it has a value. */
const nameInFull = (lastName: string, firstName: string, fields: Record<string, unknown>) =>
  [lastName, firstName, fields[PATRONYMIC]].filter((x): x is string => typeof x === 'string' && x !== '').join(' ')

/**
 * The patients list: who is on the ward, who has left, or both.
 * @param now the clock for days on the ward
 */
export async function listPatients(db: Db, status: PatientStatus, now = new Date()): Promise<PatientListRow[]> {
  const [beds, stays, statuses, defs] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .select([
        'patients.id as patientId', 'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields',
        'admissions.id as admissionId', 'admissions.bed_id', 'admissions.admitted_at', 'admissions.discharged_at',
        'admissions.status_id', 'admissions.fields as stayFields',
      ])
      .orderBy('admissions.admitted_at', 'desc').execute(),
    listStatuses(db),
    listFieldDefs(db),
  ])
  const statusById = new Map(statuses.map((s) => [s.id, s]))

  // One row per patient: the open stay if there is one, otherwise the latest.
  const latest = new Map<string, (typeof stays)[number]>()
  for (const s of stays) {
    const seen = latest.get(s.patientId)
    if (!seen || (seen.discharged_at !== null && s.discharged_at === null)) latest.set(s.patientId, s)
  }
  const chosen = [...latest.values()].filter((s) => status === 'all' || (status === 'in') === (s.discharged_at === null))

  const open = chosen.filter((s) => s.discharged_at === null).map((s) => s.admissionId)
  const [doses] = await Promise.all([
    open.length
      ? db.selectFrom('administrations as a').innerJoin('drugs', 'drugs.id', 'a.drug_id')
          .select(['a.admission_id', 'a.given_at', 'a.quantity', 'drugs.name', 'drugs.unit'])
          .where('a.admission_id', 'in', open)
          .where('a.given_at', '=', sql<string>`(select max(b.given_at) from administrations b where b.admission_id = a.admission_id)`)
          .execute()
      : [],
  ])
  const lastDose = new Map(doses.map((d) => [d.admission_id, { drug: d.name, quantity: quantityText(d.quantity, d.unit), at: d.given_at }]))
  const order = new Map([...beds.keys()].map((id, i) => [id, i]))

  return chosen.map((s): PatientListRow => {
    const bed = beds.get(s.bed_id)
    const onWard = s.discharged_at === null
    const st = statusById.get(s.status_id)
    const fields = readFields(s.patientFields)
    const stayFields = readFields(s.stayFields)
    return {
      id: s.patientId,
      name: fullName(s.last_name, s.first_name),
      historyNo: s.history_no,
      admissionId: onWard ? s.admissionId : null,
      bed: onWard && bed ? plainRef(bed) : null,
      admittedAt: s.admitted_at,
      dischargedAt: s.discharged_at,
      days: stayDays(s.admitted_at, s.discharged_at, now),
      status: st ? brief(st) : null,
      fields,
      stayFields,
      lastDose: lastDose.get(s.admissionId) ?? null,
      fieldsText: readableFields(defs, 'patient', fields),
      stayFieldsText: readableFields(defs, 'admission', stayFields),
    }
  }).sort((a, b) => {
    // On the ward first, in bed order; then those who left, most recent first.
    if (a.bed && b.bed) return (order.get(a.bed.id) ?? 0) - (order.get(b.bed.id) ?? 0)
    if (a.bed || b.bed) return a.bed ? -1 : 1
    return (b.dischargedAt ?? '').localeCompare(a.dischargedAt ?? '') || a.name.localeCompare(b.name, 'uk')
  })
}

/**
 * The patients a name, history number or bed may mean, best first: on the ward and those who
 * left, with their stay (admissionId, bed, status) when on the ward. Names match in any case and
 * either order (shared/utils/personMatch), so «Павленку Назару» finds Павленко Назар.
 */
export async function findPatients(db: Db, { q }: { q: string }, limit = 10): Promise<(PatientListRow & { score: number })[]> {
  const rows = await listPatients(db, 'all')
  return rows.map((r) => ({ ...r, score: personScore(q, personText(r)) }))
    .filter((r) => r.score >= FOUND)
    .sort((a, b) => b.score - a.score || Number(Boolean(b.bed)) - Number(Boolean(a.bed)))
    .slice(0, limit)
}

/**
 * Find someone by history number while admitting, to re-admit instead of creating a duplicate.
 * @returns `{ patient, alreadyIn }`: `alreadyIn` the words `admit` refuses with while they are on the ward
 */
export async function findByHistory(db: Db, historyNo: string): Promise<HistoryLookup> {
  const p = await db.selectFrom('patients').selectAll().where('history_no', '=', historyNo.trim()).executeTakeFirst()
  if (!p) return { patient: null, alreadyIn: null }
  const open = await openStayOf(db, p.id)
  const bed = open ? (await bedRefs(db)).get(open.bed_id) : undefined
  const patient: KnownPatient = { lastName: p.last_name, firstName: p.first_name, fields: readFields(p.fields), bed: bed ? plainRef(bed) : null }
  return { patient, alreadyIn: bed ? t('ward.admit.alreadyIn', { name: fullName(p.last_name, p.first_name), bed: bed.label }) : null }
}

/**
 * Everything on the patient's page in one request: details, the current or last stay with its next steps, the stays' history, recent doses and changes.
 * @param now the clock for days on the ward
 * @throws AppError 404
 */
export async function getPatient(db: Db, id: string, now = new Date()): Promise<PatientDetail> {
  const p = await db.selectFrom('patients').selectAll().where('id', '=', id as PatientId).executeTakeFirst()
  if (!p) throw notFound(t('ward.nouns.patient'))

  const [beds, stays, transfers, doses, doseCount, audits, statuses, defs] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').selectAll().where('patient_id', '=', p.id).orderBy('admitted_at').execute(),
    db.selectFrom('transfers').innerJoin('admissions', 'admissions.id', 'transfers.admission_id').leftJoin('users', 'users.id', 'transfers.user_id')
      .select(['transfers.admission_id', 'transfers.moved_at', 'transfers.from_bed_id', 'transfers.to_bed_id', 'users.name as by'])
      .where('admissions.patient_id', '=', p.id).execute(),
    db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id')
      .innerJoin('drugs', 'drugs.id', 'a.drug_id').innerJoin('users', 'users.id', 'a.given_by')
      .select(['a.id', 'a.given_at', 'a.quantity', 'drugs.name', 'drugs.fields', 'drugs.unit', 'users.name as by'])
      .where('admissions.patient_id', '=', p.id).orderBy('a.given_at', 'desc').limit(8).execute(),
    db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id')
      .select((eb) => eb.fn.countAll<number>().as('n')).where('admissions.patient_id', '=', p.id).executeTakeFirstOrThrow(),
    db.selectFrom('audit_log').leftJoin('users', 'users.id', 'audit_log.user_id')
      .select(['audit_log.at', 'audit_log.action', 'audit_log.data', 'users.name as by'])
      .where('audit_log.object', '=', 'patient').where('audit_log.object_id', '=', p.id)
      .orderBy('audit_log.id', 'desc').limit(40).execute(),
    listStatuses(db),
    listFieldDefs(db),
  ])
  const statusById = new Map(statuses.map((s) => [s.id, s]))
  const byKey = new Map(statuses.map((s) => [s.key, s]))
  const drugDefs = defs.filter((d) => d.object === 'drug')

  const parsed = audits.map(readPatientAudit)
  const events = stayEvents(stays, transfers, parsed, statuses, (bedId) => beds.get(bedId)?.label ?? t('ward.history.someBed'))

  const current = stays.find((s) => s.discharged_at === null) ?? stays.at(-1)
  const currentBed = current ? beds.get(current.bed_id) : undefined
  const status = current ? statusById.get(current.status_id) : undefined
  const next = current && !current.discharged_at && status
    ? status.next.map((k) => byKey.get(k)).filter((s): s is StayStatus => Boolean(s && !s.archived)).map(brief)
    : []

  const fields = readFields(p.fields)
  const stayFields = current ? readFields(current.fields) : {}
  return {
    id: p.id, historyNo: p.history_no, lastName: p.last_name, firstName: p.first_name, fullName: nameInFull(p.last_name, p.first_name, fields), fields,
    stay: current
      ? {
          id: current.id, bed: currentBed ? plainRef(currentBed) : null, admittedAt: current.admitted_at, dischargedAt: current.discharged_at, days: stayDays(current.admitted_at, current.discharged_at, now),
          status: status ? brief(status) : null, next, fields: stayFields, fieldsText: readableFields(defs, 'admission', stayFields),
        }
      : null,
    events,
    doses: doses.map((d) => ({ id: d.id, at: d.given_at, drug: [d.name, drugDetail(drugDefs, d.fields)].filter(Boolean).join(', '), quantity: quantityText(d.quantity, d.unit), by: d.by })),
    doseCount: Number(doseCount.n),
    changes: parsed.flatMap((a) => describeEntry(a, defs).map((text): StayEvent => ({ at: a.at, text, by: a.by }))),
    fieldsText: readableFields(defs, 'patient', fields),
  }
}

/* ---------- changing ---------- */

/**
 * Admit to a free bed in the clinic's starting status. A history number already on file
 * re-admits that patient (and updates their details). Fields are checked against the clinic's definitions.
 * @param input.admittedAt when a patient already on the ward came, while setting up; now when left out
 * @param now the clock
 * @returns `{ patientId, admissionId, message, ignored }`
 * @throws AppError 404, 409 `bed_closed`, 409 `bed_taken`, 409 `already_admitted`, 422 `future`, ValidationError 422 with both sets of fields' problems
 */
export async function admit(
  db: Db,
  user: CurrentUser,
  input: { bedId: string; historyNo: string; lastName: string; firstName: string; fields: Record<string, unknown>; stayFields: Record<string, unknown>; admittedAt?: string | undefined },
  now = new Date(),
) {
  const bed = await requireFreeBed(db, input.bedId)
  if (input.admittedAt && Date.parse(input.admittedAt) > now.getTime() + CLOCK_SKEW_MS) throw new AppError(422, 'future', t('ward.admit.future'), 'admittedAt')
  const at = input.admittedAt ? new Date(input.admittedAt).toISOString() : now.toISOString()
  const known = await db.selectFrom('patients').selectAll().where('history_no', '=', input.historyNo).executeTakeFirst()
  if (known) {
    const open = await openStayOf(db, known.id)
    if (open) {
      const where = (await bedRefs(db)).get(open.bed_id)?.label ?? t('ward.bed.someBed')
      throw new AppError(409, 'already_admitted', t('ward.admit.alreadyIn', { name: fullName(known.last_name, known.first_name), bed: where }), 'historyNo')
    }
  }
  const storedFields = known ? readFields(known.fields) : {}
  // Both sets of fields are checked before anything is refused, so every problem comes back at once.
  const [patientCheck, stayCheck] = await Promise.allSettled([
    checkFields(db, 'patient', input.fields, storedFields, { path: 'fields' }),
    checkFields(db, 'admission', input.stayFields, {}, { path: 'stayFields' }),
  ])
  const problems = [patientCheck, stayCheck].flatMap((c) => {
    if (c.status === 'fulfilled') return []
    if (c.reason instanceof ValidationError) return c.reason.errors
    throw c.reason
  })
  if (problems.length || patientCheck.status === 'rejected' || stayCheck.status === 'rejected') throw new ValidationError(problems)
  const { json: patientJson, values: patientValues } = patientCheck.value
  const { json: stayJson } = stayCheck.value
  const ignored = [...patientCheck.value.ignored, ...stayCheck.value.ignored]
  const status = await initialStatus(db)

  const patientId: PatientId = known?.id ?? newId('patient')
  const admissionId: AdmissionId = newId('admission')
  const changes = known
    ? [...fieldChanges('', { lastName: known.last_name, firstName: known.first_name }, { lastName: input.lastName, firstName: input.firstName }), ...fieldChanges('fields', storedFields, patientValues)]
    : []

  try {
    await db.transaction().execute(async (trx) => {
      if (!known) {
        await trx.insertInto('patients').values({ id: patientId, history_no: input.historyNo, last_name: input.lastName, first_name: input.firstName, fields: patientJson, created_at: at }).execute()
      } else if (changes.length) {
        await trx.updateTable('patients').set({ last_name: input.lastName, first_name: input.firstName, fields: patientJson }).where('id', '=', patientId).execute()
      }
      await trx.insertInto('admissions').values({
        id: admissionId, patient_id: patientId, bed_id: bed.id, status_id: status.id, admitted_at: at, discharged_at: null, fields: stayJson,
      }).execute()
    })
  } catch (error) {
    // Someone else took the bed between the check and the insert (one open stay per bed is a unique index).
    if (isUniqueViolation(error)) throw bedTaken(bed.label)
    throw error
  }

  await auditPatient(db, user, patientId, 'admit', { admissionId, bed: bed.label, readmitted: Boolean(known) }, now)
  if (changes.length) await auditPatient(db, user, patientId, 'update', { changes }, now)
  return { patientId, admissionId, message: t('ward.admit.done', { name: shortName(input.lastName, input.firstName), bed: bed.label }), ignored }
}

/**
 * Move a stay to another bed. The stay keeps its id; the move is kept in `transfers`.
 * @param opts.swap when the bed is taken, the two stays change places in one step
 * @returns `{ message, admissionId, bed, swapped?, warnings }`: warnings such as a patient in isolation now sharing a room
 * @throws AppError 409 `not_admitted`, 422 `same_bed`, 404, 409 `bed_closed`, 409 `bed_taken` (naming who is there) without `swap`
 */
export async function transfer(db: Db, user: CurrentUser, admissionId: string, bedId: string, opts: { swap?: boolean } = {}, now = new Date()) {
  const stay = await openStay(db, admissionId)
  if (stay.bed_id === bedId) throw new AppError(422, 'same_bed', t('ward.transfer.sameBed'), 'bedId')
  const beds = await bedRefs(db)
  const to = requireOpenBed(beds, bedId)
  const from = beds.get(stay.bed_id)!
  const there = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.patient_id', 'patients.last_name', 'patients.first_name'])
    .where('admissions.bed_id', '=', to.id).where('admissions.discharged_at', 'is', null).executeTakeFirst()
  if (there && !opts.swap) throw bedTaken(to.label, t('ward.transfer.takenSwap', { bed: to.label, name: shortName(there.last_name, there.first_name) }))
  const at = now.toISOString()
  try {
    await db.transaction().execute(async (trx) => {
      if (there) {
        // Two stays change beds at once. One open stay per bed is a unique index, so the one moving
        // in stands aside for a moment (not open) inside this transaction; nobody else ever sees it.
        await trx.updateTable('admissions').set({ discharged_at: at }).where('id', '=', stay.id).execute()
        await trx.updateTable('admissions').set({ bed_id: stay.bed_id }).where('id', '=', there.id).execute()
        await trx.updateTable('admissions').set({ bed_id: to.id, discharged_at: null }).where('id', '=', stay.id).execute()
        await trx.insertInto('transfers').values({ id: newId('transfer'), admission_id: there.id, from_bed_id: to.id, to_bed_id: stay.bed_id, moved_at: at, user_id: user.id as UserId }).execute()
      } else {
        await trx.updateTable('admissions').set({ bed_id: to.id }).where('id', '=', stay.id).execute()
      }
      await trx.insertInto('transfers').values({ id: newId('transfer'), admission_id: stay.id, from_bed_id: stay.bed_id, to_bed_id: to.id, moved_at: at, user_id: user.id as UserId }).execute()
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw bedTaken(to.label)
    throw error
  }
  await auditPatient(db, user, stay.patient_id, 'transfer', { admissionId: stay.id, from: from.code, to: to.code }, now)
  if (there) await auditPatient(db, user, there.patient_id, 'transfer', { admissionId: there.id, from: to.code, to: from.code }, now)
  const name = shortName(stay.last_name, stay.first_name)
  const otherName = there ? shortName(there.last_name, there.first_name) : ''
  return {
    message: there ? t('ward.transfer.swapped', { a: name, b: otherName }) : t('ward.transfer.done', { name, bed: to.label }),
    admissionId: stay.id, bed: plainRef(to),
    ...(there ? { swapped: { admissionId: there.id as string, bed: plainRef(from) } } : {}),
    warnings: await isolationWarnings(db, [stay.id, ...(there ? [there.id] : [])]),
  }
}

/**
 * Where a stay can be moved: the free beds, and the beds of everyone else on the ward to change
 * places with (`transfer` with `swap: true`), both in board order.
 * @throws AppError 409 `not_admitted` for a stay that ended
 */
export async function transferOptions(db: Db, admissionId: string): Promise<TransferOptions> {
  const stay = await openStay(db, admissionId)
  const [beds, others] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .select(['admissions.id', 'admissions.bed_id', 'patients.last_name', 'patients.first_name'])
      .where('admissions.discharged_at', 'is', null).where('admissions.id', '!=', stay.id).execute(),
  ])
  const byBed = new Map(others.map((o) => [o.bed_id as string, o]))
  const open = [...beds.values()].filter((b) => b.inUse && b.id !== stay.bed_id)
  return {
    free: open.filter((b) => !byBed.has(b.id)).map(plainRef),
    swappable: open.flatMap((b) => {
      const o = byBed.get(b.id)
      return o ? [{ bed: plainRef(b), admissionId: o.id, patient: shortName(o.last_name, o.first_name) }] : []
    }),
  }
}

/**
 * A stay whose status marks the bed as isolation, now in a room with someone else: said, not
 * refused (the doctor may have decided so), so nobody moves a child out of isolation unawares.
 */
async function isolationWarnings(db: Db, admissionIds: string[]): Promise<string[]> {
  const statuses = new Map((await listStatuses(db)).map((s) => [s.id, s]))
  const open = await db.selectFrom('admissions').innerJoin('beds', 'beds.id', 'admissions.bed_id').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.status_id', 'beds.room_id', 'rooms.name as room', 'patients.last_name', 'patients.first_name'])
    .where('admissions.discharged_at', 'is', null).execute()
  return open.filter((s) => admissionIds.includes(s.id) && statuses.get(s.status_id)?.look === 'isolation' && open.some((o) => o.id !== s.id && o.room_id === s.room_id))
    .map((s) => t('ward.transfer.isolationShared', { name: shortName(s.last_name, s.first_name), room: s.room }))
}

/**
 * Move a stay to one of the statuses its current status allows. A status that ends the stay
 * (discharge, transfer out) closes it now and frees the bed.
 * @param key the status's key
 * @param at when it really happened, while setting up a ward: not before admission, not in the future
 * @returns `{ message, status, endsStay, next }`: the next steps allowed from the new status
 * @throws AppError 409 `not_admitted`, 422 `unknown_status`, 422 `status_archived`, 422 `transition_not_allowed` (naming the allowed ones), 422 `future`, 422 `before_admission`
 */
export async function changeStatus(db: Db, user: CurrentUser, admissionId: string, key: string, at?: string, now = new Date()) {
  const stay = await openStay(db, admissionId)
  const when = at ? new Date(at) : now
  if (at && when.getTime() > now.getTime() + CLOCK_SKEW_MS) throw new AppError(422, 'future', t('ward.status.future'), 'at')
  if (at && when.toISOString() < stay.admitted_at) throw new AppError(422, 'before_admission', t('ward.status.beforeAdmission'), 'at')
  const statuses = await listStatuses(db)
  const from = statuses.find((s) => s.id === stay.status_id)
  const to = statuses.find((s) => s.key === key)
  if (!to) throw new AppError(422, 'unknown_status', t('ward.status.unknown'), 'status')
  if (to.archived) throw new AppError(422, 'status_archived', t('ward.status.archived', { label: to.label }), 'status')
  if (from && !from.archived && !from.next.includes(to.key)) {
    const allowed = from.next.map((k) => statuses.find((s) => s.key === k && !s.archived)?.label).filter(Boolean).join(', ') || t('ward.status.nothingAllowed')
    throw new AppError(422, 'transition_not_allowed', t('ward.status.notAllowed', { from: from.label, to: to.label, allowed }), 'status')
  }
  await db.updateTable('admissions').set({ status_id: to.id, ...(to.endsStay ? { discharged_at: when.toISOString() } : {}) }).where('id', '=', stay.id).execute()
  await auditPatient(db, user, stay.patient_id, 'status', { admissionId: stay.id, from: from?.label ?? '—', to: to.label, ends: to.endsStay, ...(at ? { at: when.toISOString() } : {}) }, now)
  const next = to.endsStay ? [] : to.next.filter((k) => statuses.some((s) => s.key === k && !s.archived))
  return { message: to.endsStay ? `${to.label}: ${shortName(stay.last_name, stay.first_name)}` : `${shortName(stay.last_name, stay.first_name)}: ${to.label.toLowerCase()}`, status: to.key, endsStay: to.endsStay, next }
}

/**
 * Save part of the patient's record: name columns and/or some fields (one section of the page).
 * @returns the names and fields as saved, `ignored` and `cleared` (see `checkFields`)
 * @throws AppError 404, ValidationError 422
 */
export async function updatePatient(db: Db, user: CurrentUser, id: string, input: { lastName?: string; firstName?: string; fields: Record<string, unknown> }, now = new Date()) {
  const p = await db.selectFrom('patients').selectAll().where('id', '=', id as PatientId).executeTakeFirst()
  if (!p) throw notFound(t('ward.nouns.patient'))
  const stored = readFields(p.fields)
  const { values, json, ignored, cleared } = await checkFields(db, 'patient', input.fields, stored, { path: 'fields', only: new Set(Object.keys(input.fields)) })
  const names = { lastName: input.lastName ?? p.last_name, firstName: input.firstName ?? p.first_name }
  const changes = [...fieldChanges('', { lastName: p.last_name, firstName: p.first_name }, names), ...fieldChanges('fields', stored, values)]
  if (changes.length) {
    await db.updateTable('patients').set({ last_name: names.lastName, first_name: names.firstName, fields: json }).where('id', '=', p.id).execute()
    await auditPatient(db, user, p.id, 'update', { changes }, now)
  }
  return { message: t('ward.patient.saved'), ...names, fields: values, ignored, cleared }
}

/**
 * Save some of an open stay's fields.
 * @returns the fields as saved, `ignored` and `cleared` (see `checkFields`)
 * @throws AppError 409 `not_admitted` for a stay that ended, ValidationError 422
 */
export async function updateStay(db: Db, user: CurrentUser, admissionId: string, input: { fields: Record<string, unknown> }, now = new Date()) {
  const stay = await openStay(db, admissionId)
  const stored = readFields(stay.fields)
  const { values, json, ignored, cleared } = await checkFields(db, 'admission', input.fields, stored, { path: 'fields', only: new Set(Object.keys(input.fields)) })
  const changes = fieldChanges('stayFields', stored, values)
  if (changes.length) {
    await db.updateTable('admissions').set({ fields: json }).where('id', '=', stay.id).execute()
    await auditPatient(db, user, stay.patient_id, 'update', { changes }, now)
  }
  return { message: t('ward.patient.saved'), fields: values, ignored, cleared }
}
