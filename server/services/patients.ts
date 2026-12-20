import { sql } from 'kysely'
import { newId, type AdmissionId, type PatientId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { formatValue } from '#shared/fields/engine'
import type { FieldDef, FieldValues, StayStatus } from '#shared/fields/types'
import type { BedRef, KnownPatient, PatientDetail, PatientListRow, StayEvent } from '#shared/types/patients'
import { t, type MessageKey } from '#shared/i18n'
import { CLOCK_SKEW_MS } from '#shared/schemas/administrations'
import type { PatientStatus } from '#shared/schemas/patients'
import { bedCode, bedLabel } from '#shared/utils/beds'
import { FOUND, personScore, personText } from '#shared/utils/personMatch'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, ValidationError, bedTaken, notFound } from './errors'
import { checkFields, drugDetail, listFieldDefs, readFields, readableFields } from './fields'
import { brief, initialStatus, listStatuses } from './statuses'

/* ---------- beds ---------- */

/** Every bed with its room, so ids can become "Палата 506, ліжко 1" without another query. */
async function bedRefs(db: Db): Promise<Map<string, BedRef & { inUse: boolean }>> {
  const rows = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'beds.archived_at', 'rooms.name as roomName'])
    .orderBy('rooms.sort').orderBy('beds.sort').execute()
  return new Map(rows.map((r) => [r.id, {
    id: r.id, roomName: r.roomName, number: r.number, code: bedCode(r.roomName, r.number), label: bedLabel(r.roomName, r.number), inUse: r.in_use === 1 && r.archived_at === null,
  }]))
}

const plainRef = ({ inUse: _inUse, ...ref }: BedRef & { inUse: boolean }): BedRef => ref

/** Beds a patient can be put in: open for use and nobody on them. */
export async function freeBeds(db: Db): Promise<BedRef[]> {
  const [beds, taken] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').select('bed_id').where('discharged_at', 'is', null).execute(),
  ])
  const busy = new Set(taken.map((t) => t.bed_id))
  return [...beds.values()].filter((b) => b.inUse && !busy.has(b.id)).map(plainRef)
}

async function requireFreeBed(db: Db, bedId: string): Promise<BedRef> {
  const bed = (await bedRefs(db)).get(bedId)
  if (!bed) throw notFound(t('ward.nouns.bed'))
  if (!bed.inUse) throw new AppError(409, 'bed_closed', t('ward.bed.closedError', { bed: bed.label }), 'bedId')
  const busy = await db.selectFrom('admissions').select('id').where('bed_id', '=', bed.id).where('discharged_at', 'is', null).executeTakeFirst()
  if (busy) throw bedTaken(bed.label)
  return plainRef(bed)
}

async function openStay(db: Db, admissionId: string) {
  const stay = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.bed_id', 'admissions.patient_id', 'admissions.status_id', 'admissions.fields', 'admissions.admitted_at', 'patients.last_name', 'patients.first_name'])
    .where('admissions.id', '=', admissionId as AdmissionId).where('admissions.discharged_at', 'is', null).executeTakeFirst()
  if (!stay) throw new AppError(409, 'not_admitted', t('ward.status.stayEnded'))
  return stay
}

/* ---------- reading ---------- */

/** The patients list: who is on the ward, who has left, or both. */
export async function listPatients(db: Db, status: PatientStatus): Promise<PatientListRow[]> {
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
export async function findPatients(db: Db, query: string, limit = 10): Promise<(PatientListRow & { score: number })[]> {
  const rows = await listPatients(db, 'all')
  return rows.map((r) => ({ ...r, score: personScore(query, personText(r)) }))
    .filter((r) => r.score >= FOUND)
    .sort((a, b) => b.score - a.score || Number(Boolean(b.bed)) - Number(Boolean(a.bed)))
    .slice(0, limit)
}

/** Find someone by history number while admitting, to re-admit instead of creating a duplicate. */
export async function findByHistory(db: Db, historyNo: string): Promise<KnownPatient | null> {
  const p = await db.selectFrom('patients').selectAll().where('history_no', '=', historyNo.trim()).executeTakeFirst()
  if (!p) return null
  const open = await db.selectFrom('admissions').select('bed_id').where('patient_id', '=', p.id).where('discharged_at', 'is', null).executeTakeFirst()
  const bed = open ? (await bedRefs(db)).get(open.bed_id) : undefined
  return { lastName: p.last_name, firstName: p.first_name, fields: readFields(p.fields), bed: bed ? plainRef(bed) : null }
}

/* ---------- history ---------- */

const COLUMN_LABEL: Record<string, MessageKey> = { lastName: 'ward.patient.lastName', firstName: 'ward.patient.firstName', isolation: 'ward.bedStates.isolation' }
/** Entries written before these became fields (migration 0004) used the old column names. */
const LEGACY: Record<string, string> = { patronymic: 'fields.patronymic', birthDate: 'fields.birth_date', plannedDischargeOn: 'stayFields.planned_discharge' }
type Change = { field: string; from: unknown; to: unknown }

/** Turn one audit entry into lines a nurse can read, in the words of the clinic's own fields. */
function describe(action: string, data: Record<string, unknown>, defs: FieldDef[]): string[] {
  const shown = (raw: string, value: unknown) => {
    const field = LEGACY[raw] ?? raw
    if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no').toLowerCase()
    const def = defs.find((d) => `${d.object === 'patient' ? 'fields' : 'stayFields'}.${d.key}` === field)
    if (!def) return value === null || value === undefined || value === '' ? '—' : String(value)
    return formatValue(def, { [def.key]: value as FieldValues[string] })
  }
  const columnLabel = (field: string) => { const key = COLUMN_LABEL[field]; return key && t(key) }
  const label = (raw: string, field = LEGACY[raw] ?? raw) => columnLabel(field) ?? defs.find((d) => `${d.object === 'patient' ? 'fields' : 'stayFields'}.${d.key}` === field)?.label ?? field
  switch (action) {
    case 'admit': return [t(data['readmitted'] ? 'ward.history.readmitted' : 'ward.history.admitted', { bed: String(data['bed']) })]
    case 'transfer': return [t('ward.history.transferredFrom', { from: String(data['from']), to: String(data['to']) })]
    case 'status': return [t('ward.history.status', { from: String(data['from']), to: String(data['to']) })]
    case 'discharge': return [t('ward.history.discharged')]
    case 'update': return ((data['changes'] ?? []) as Change[]).map((c) => `${label(c.field)}: ${shown(c.field, c.from)} → ${shown(c.field, c.to)}`)
    default: return [action]
  }
}

/** What changed between two sets of values, as audit entries ("fields.weight: 27.9 → 27.4"). */
function diff(prefix: string, before: Record<string, unknown>, after: Record<string, unknown>): Change[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
    .map((k) => ({ field: prefix ? `${prefix}.${k}` : k, from: before[k] ?? null, to: after[k] ?? null }))
}

/**
 * Everything on the patient's page in one request: details, the current or last stay with its next steps, the stays' history, recent doses and changes.
 * @throws AppError 404
 */
export async function getPatient(db: Db, id: string): Promise<PatientDetail> {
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

  const label = (bedId: string) => beds.get(bedId)?.label ?? t('ward.history.someBed')
  const parsed = audits.map((a) => ({ ...a, data: JSON.parse(a.data) as Record<string, unknown> }))
  const byStay = (action: string, admissionId: string) => parsed.filter((a) => a.action === action && a.data['admissionId'] === admissionId)

  const events: StayEvent[] = []
  for (const s of stays) {
    const moves = transfers.filter((t) => t.admission_id === s.id).sort((a, b) => a.moved_at.localeCompare(b.moved_at))
    events.push({ at: s.admitted_at, text: t('ward.history.admitted', { bed: label(moves[0]?.from_bed_id ?? s.bed_id) }), by: byStay('admit', s.id)[0]?.by ?? null })
    for (const m of moves) events.push({ at: m.moved_at, text: t('ward.history.transferred', { bed: label(m.to_bed_id) }), by: m.by })
    // A status set while moving the ward to OpenWard carries the time it really happened.
    for (const a of byStay('status', s.id)) if (!a.data['ends']) events.push({ at: typeof a.data['at'] === 'string' ? a.data['at'] : a.at, text: String(a.data['to']), by: a.by })
    if (s.discharged_at) {
      const ended = byStay('status', s.id).find((a) => a.data['ends']) ?? byStay('discharge', s.id)[0]
      events.push({ at: s.discharged_at, text: statusById.get(s.status_id)?.label ?? t('ward.history.discharged'), by: ended?.by ?? null })
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at))

  const current = stays.find((s) => s.discharged_at === null) ?? stays.at(-1)
  const currentBed = current ? beds.get(current.bed_id) : undefined
  const status = current ? statusById.get(current.status_id) : undefined
  const next = current && !current.discharged_at && status
    ? status.next.map((k) => byKey.get(k)).filter((s): s is StayStatus => Boolean(s && !s.archived)).map(brief)
    : []

  const fields = readFields(p.fields)
  const stayFields = current ? readFields(current.fields) : {}
  return {
    id: p.id, historyNo: p.history_no, lastName: p.last_name, firstName: p.first_name, fields,
    stay: current
      ? {
          id: current.id, bed: currentBed ? plainRef(currentBed) : null, admittedAt: current.admitted_at, dischargedAt: current.discharged_at,
          status: status ? brief(status) : null, next, fields: stayFields, fieldsText: readableFields(defs, 'admission', stayFields),
        }
      : null,
    events,
    doses: doses.map((d) => ({ id: d.id, at: d.given_at, drug: [d.name, drugDetail(drugDefs, d.fields)].filter(Boolean).join(', '), quantity: quantityText(d.quantity, d.unit), by: d.by })),
    doseCount: Number(doseCount.n),
    changes: parsed.flatMap((a) => describe(a.action, a.data, defs).map((text): StayEvent => ({ at: a.at, text, by: a.by }))),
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
    const open = await db.selectFrom('admissions').select('bed_id').where('patient_id', '=', known.id).where('discharged_at', 'is', null).executeTakeFirst()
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
    ? [...diff('', { lastName: known.last_name, firstName: known.first_name }, { lastName: input.lastName, firstName: input.firstName }), ...diff('fields', storedFields, patientValues)]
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
    if (String(error).includes('UNIQUE')) throw bedTaken(bed.label)
    throw error
  }

  await audit(db, { userId: user.id, action: 'admit', object: 'patient', objectId: patientId, data: { admissionId, bed: bed.label, readmitted: Boolean(known) } })
  if (changes.length) await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: patientId, data: { changes } })
  return { patientId, admissionId, message: t('ward.admit.done', { name: shortName(input.lastName, input.firstName), bed: bed.label }), ignored }
}

/**
 * Move a stay to another bed. The stay keeps its id; the move is kept in `transfers`.
 * @param opts.swap when the bed is taken, the two stays change places in one step
 * @returns `{ message, admissionId, bed, swapped?, warnings }`: warnings such as a patient in isolation now sharing a room
 * @throws AppError 409 `not_admitted`, 422 `same_bed`, 404, 409 `bed_closed`, 409 `bed_taken` (naming who is there) without `swap`
 */
export async function transfer(db: Db, user: CurrentUser, admissionId: string, bedId: string, now = new Date(), opts: { swap?: boolean } = {}) {
  const stay = await openStay(db, admissionId)
  if (stay.bed_id === bedId) throw new AppError(422, 'same_bed', t('ward.transfer.sameBed'), 'bedId')
  const beds = await bedRefs(db)
  const to = beds.get(bedId)
  if (!to) throw notFound(t('ward.nouns.bed'))
  if (!to.inUse) throw new AppError(409, 'bed_closed', t('ward.bed.closedError', { bed: to.label }), 'bedId')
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
    if (String(error).includes('UNIQUE')) throw bedTaken(to.label)
    throw error
  }
  await audit(db, { userId: user.id, action: 'transfer', object: 'patient', objectId: stay.patient_id, data: { admissionId: stay.id, from: from.code, to: to.code } })
  if (there) await audit(db, { userId: user.id, action: 'transfer', object: 'patient', objectId: there.patient_id, data: { admissionId: there.id, from: to.code, to: from.code } })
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
export async function changeStatus(db: Db, user: CurrentUser, admissionId: string, key: string, now = new Date(), at?: string) {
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
  await audit(db, { userId: user.id, action: 'status', object: 'patient', objectId: stay.patient_id, data: { admissionId: stay.id, from: from?.label ?? '—', to: to.label, ends: to.endsStay, ...(at ? { at: when.toISOString() } : {}) } })
  const next = to.endsStay ? [] : to.next.filter((k) => statuses.some((s) => s.key === k && !s.archived))
  return { message: to.endsStay ? `${to.label}: ${shortName(stay.last_name, stay.first_name)}` : `${shortName(stay.last_name, stay.first_name)}: ${to.label.toLowerCase()}`, status: to.key, endsStay: to.endsStay, next }
}

/**
 * Save part of the patient's record: name columns and/or some fields (one section of the page).
 * @returns the names and fields as saved, `ignored` and `cleared` (see `checkFields`)
 * @throws AppError 404, ValidationError 422
 */
export async function updatePatient(db: Db, user: CurrentUser, id: string, input: { lastName?: string; firstName?: string; fields: Record<string, unknown> }) {
  const p = await db.selectFrom('patients').selectAll().where('id', '=', id as PatientId).executeTakeFirst()
  if (!p) throw notFound(t('ward.nouns.patient'))
  const stored = readFields(p.fields)
  const { values, json, ignored, cleared } = await checkFields(db, 'patient', input.fields, stored, { path: 'fields', only: new Set(Object.keys(input.fields)) })
  const names = { lastName: input.lastName ?? p.last_name, firstName: input.firstName ?? p.first_name }
  const changes = [...diff('', { lastName: p.last_name, firstName: p.first_name }, names), ...diff('fields', stored, values)]
  if (changes.length) {
    await db.updateTable('patients').set({ last_name: names.lastName, first_name: names.firstName, fields: json }).where('id', '=', p.id).execute()
    await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: p.id, data: { changes } })
  }
  return { message: t('ward.patient.saved'), ...names, fields: values, ignored, cleared }
}

/**
 * Save some of an open stay's fields.
 * @returns the fields as saved, `ignored` and `cleared` (see `checkFields`)
 * @throws AppError 409 `not_admitted` for a stay that ended, ValidationError 422
 */
export async function updateStay(db: Db, user: CurrentUser, admissionId: string, input: { fields: Record<string, unknown> }) {
  const stay = await openStay(db, admissionId)
  const stored = readFields(stay.fields)
  const { values, json, ignored, cleared } = await checkFields(db, 'admission', input.fields, stored, { path: 'fields', only: new Set(Object.keys(input.fields)) })
  const changes = diff('stayFields', stored, values)
  if (changes.length) {
    await db.updateTable('admissions').set({ fields: json }).where('id', '=', stay.id).execute()
    await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: stay.patient_id, data: { changes } })
  }
  return { message: t('ward.patient.saved'), fields: values, ignored, cleared }
}
