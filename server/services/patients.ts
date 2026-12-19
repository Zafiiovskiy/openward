import { sql } from 'kysely'
import { newId, type AdmissionId, type PatientId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import type { BedRef, ChangeRow, KnownPatient, PatientDetail, PatientListRow, StayEvent } from '#shared/types/patients'
import type { PatientStatus } from '#shared/schemas/patients'
import { bedCode, bedLabel } from '#shared/utils/beds'
import { formatDay } from '#shared/utils/dates'
import { fullName, shortName } from '#shared/utils/names'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../db/client'
import { audit } from './audit'
import { bedState } from './board'
import { AppError, notFound } from './errors'

/* ---------- beds ---------- */

/** Every bed with its room, so ids can become "Палата 506, ліжко 1" without another query. */
async function bedRefs(db: Db): Promise<Map<string, BedRef & { inUse: boolean }>> {
  const rows = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'rooms.name as roomName'])
    .orderBy('rooms.sort').orderBy('beds.sort').execute()
  return new Map(rows.map((r) => [r.id, {
    id: r.id, roomName: r.roomName, number: r.number, code: bedCode(r.roomName, r.number), label: bedLabel(r.roomName, r.number), inUse: r.in_use === 1,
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
  if (!bed) throw notFound('Ліжко')
  if (!bed.inUse) throw new AppError(409, 'bed_closed', `${bed.label} закрите.`, 'bedId')
  const busy = await db.selectFrom('admissions').select('id').where('bed_id', '=', bed.id).where('discharged_at', 'is', null).executeTakeFirst()
  if (busy) throw new AppError(409, 'bed_taken', `${bed.label} уже зайняте. Оберіть інше.`, 'bedId')
  return plainRef(bed)
}

async function openStay(db: Db, admissionId: string) {
  const stay = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .select(['admissions.id', 'admissions.bed_id', 'admissions.patient_id', 'admissions.planned_discharge_on', 'admissions.isolation', 'patients.last_name', 'patients.first_name'])
    .where('admissions.id', '=', admissionId as AdmissionId).where('admissions.discharged_at', 'is', null).executeTakeFirst()
  if (!stay) throw new AppError(409, 'not_admitted', 'Пацієнта вже виписано. Оновіть сторінку.')
  return stay
}

/* ---------- reading ---------- */

/** The patients list: who is on the ward, who has left, or both. */
export async function listPatients(db: Db, status: PatientStatus, today: string): Promise<PatientListRow[]> {
  const [beds, stays] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .select([
        'patients.id as patientId', 'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.birth_date',
        'admissions.id as admissionId', 'admissions.bed_id', 'admissions.admitted_at', 'admissions.discharged_at',
        'admissions.planned_discharge_on', 'admissions.isolation',
      ])
      .orderBy('admissions.admitted_at', 'desc').execute(),
  ])

  // One row per patient: the open stay if there is one, otherwise the latest.
  const latest = new Map<string, (typeof stays)[number]>()
  for (const s of stays) {
    const seen = latest.get(s.patientId)
    if (!seen || (seen.discharged_at !== null && s.discharged_at === null)) latest.set(s.patientId, s)
  }
  const chosen = [...latest.values()].filter((s) => status === 'all' || (status === 'in') === (s.discharged_at === null))

  const open = chosen.filter((s) => s.discharged_at === null).map((s) => s.admissionId)
  const doses = open.length
    ? await db.selectFrom('administrations as a').innerJoin('drugs', 'drugs.id', 'a.drug_id')
      .select(['a.admission_id', 'a.given_at', 'a.quantity', 'drugs.name', 'drugs.unit'])
      .where('a.admission_id', 'in', open)
      .where('a.given_at', '=', sql<string>`(select max(b.given_at) from administrations b where b.admission_id = a.admission_id)`)
      .execute()
    : []
  const order = new Map([...beds.keys()].map((id, i) => [id, i]))
  const lastDose = new Map(doses.map((d) => [d.admission_id, { drug: d.name, quantity: quantityText(d.quantity, d.unit), at: d.given_at }]))

  return chosen.map((s): PatientListRow => {
    const bed = beds.get(s.bed_id)
    const onWard = s.discharged_at === null
    return {
      id: s.patientId,
      name: fullName(s.last_name, s.first_name),
      historyNo: s.history_no,
      birthDate: s.birth_date,
      admissionId: onWard ? s.admissionId : null,
      bed: onWard && bed ? plainRef(bed) : null,
      admittedAt: s.admitted_at,
      dischargedAt: s.discharged_at,
      state: onWard
        ? bedState({ inUse: true, hasAdmission: true, isolation: s.isolation === 1, plannedDischargeOn: s.planned_discharge_on }, today)
        : 'out',
      lastDose: lastDose.get(s.admissionId) ?? null,
    }
  }).sort((a, b) => {
    // On the ward first, in bed order; then those who left, most recent first.
    if (a.bed && b.bed) return (order.get(a.bed.id) ?? 0) - (order.get(b.bed.id) ?? 0)
    if (a.bed || b.bed) return a.bed ? -1 : 1
    return (b.dischargedAt ?? '').localeCompare(a.dischargedAt ?? '') || a.name.localeCompare(b.name, 'uk')
  })
}

/** Find someone by history number while admitting, to re-admit instead of creating a duplicate. */
export async function findByHistory(db: Db, historyNo: string): Promise<KnownPatient | null> {
  const p = await db.selectFrom('patients').selectAll().where('history_no', '=', historyNo.trim()).executeTakeFirst()
  if (!p) return null
  const open = await db.selectFrom('admissions').select('bed_id').where('patient_id', '=', p.id).where('discharged_at', 'is', null).executeTakeFirst()
  const bed = open ? (await bedRefs(db)).get(open.bed_id) : undefined
  return { id: p.id, lastName: p.last_name, firstName: p.first_name, patronymic: p.patronymic, birthDate: p.birth_date, bed: bed ? plainRef(bed) : null }
}

const FIELD_LABEL: Record<string, string> = {
  lastName: 'Прізвище', firstName: 'Ім’я', patronymic: 'По батькові', birthDate: 'Дата народження',
  plannedDischargeOn: 'Планова виписка', isolation: 'Ізоляція',
}
type Change = { field: string; from: string | boolean | null; to: string | boolean | null }
const shown = (field: string, value: string | boolean | null) =>
  typeof value === 'boolean' ? (value ? 'так' : 'ні') : value === null || value === '' ? '—' : field.endsWith('Date') || field.endsWith('On') ? formatDay(value) : value

/** Turn one audit entry into a line a nurse can read. */
function describe(action: string, data: Record<string, unknown>): string[] {
  switch (action) {
    case 'admit': return [`Прийнято: ${String(data['bed'])}${data['readmitted'] ? ' (повторно)' : ''}`]
    case 'transfer': return [`Переведено: ${String(data['from'])} → ${String(data['to'])}`]
    case 'discharge': return ['Виписано']
    case 'update': return ((data['changes'] ?? []) as Change[]).map((c) => `${FIELD_LABEL[c.field] ?? c.field}: ${shown(c.field, c.from)} → ${shown(c.field, c.to)}`)
    default: return [action]
  }
}

/** Everything on the patient's page in one request. */
export async function getPatient(db: Db, id: string, today: string): Promise<PatientDetail> {
  const p = await db.selectFrom('patients').selectAll().where('id', '=', id as PatientId).executeTakeFirst()
  if (!p) throw notFound('Пацієнта')

  const [beds, stays, transfers, doses, doseCount, audits] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').selectAll().where('patient_id', '=', p.id).orderBy('admitted_at').execute(),
    db.selectFrom('transfers').innerJoin('admissions', 'admissions.id', 'transfers.admission_id').leftJoin('users', 'users.id', 'transfers.user_id')
      .select(['transfers.admission_id', 'transfers.moved_at', 'transfers.from_bed_id', 'transfers.to_bed_id', 'users.name as by'])
      .where('admissions.patient_id', '=', p.id).execute(),
    db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id')
      .innerJoin('drugs', 'drugs.id', 'a.drug_id').innerJoin('users', 'users.id', 'a.given_by')
      .select(['a.id', 'a.given_at', 'a.quantity', 'drugs.name', 'drugs.detail', 'drugs.unit', 'users.name as by'])
      .where('admissions.patient_id', '=', p.id).orderBy('a.given_at', 'desc').limit(8).execute(),
    db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id')
      .select((eb) => eb.fn.countAll<number>().as('n')).where('admissions.patient_id', '=', p.id).executeTakeFirstOrThrow(),
    db.selectFrom('audit_log').leftJoin('users', 'users.id', 'audit_log.user_id')
      .select(['audit_log.at', 'audit_log.action', 'audit_log.data', 'users.name as by'])
      .where('audit_log.object', '=', 'patient').where('audit_log.object_id', '=', p.id)
      .orderBy('audit_log.id', 'desc').limit(30).execute(),
  ])

  const code = (bedId: string) => beds.get(bedId)?.label ?? 'ліжко'
  const events: StayEvent[] = []
  const admitted = new Map(audits.filter((a) => a.action === 'admit').map((a) => [String((JSON.parse(a.data) as Record<string, unknown>)['admissionId']), a.by]))
  const discharged = new Map(audits.filter((a) => a.action === 'discharge').map((a) => [String((JSON.parse(a.data) as Record<string, unknown>)['admissionId']), a.by]))
  for (const s of stays) {
    const moves = transfers.filter((t) => t.admission_id === s.id).sort((a, b) => a.moved_at.localeCompare(b.moved_at))
    const startBed = moves[0]?.from_bed_id ?? s.bed_id
    events.push({ at: s.admitted_at, text: `Прийнято: ${code(startBed)}`, by: admitted.get(s.id) ?? null })
    for (const m of moves) events.push({ at: m.moved_at, text: `Переведено: ${code(m.to_bed_id)}`, by: m.by })
    if (s.discharged_at) events.push({ at: s.discharged_at, text: 'Виписано', by: discharged.get(s.id) ?? null })
  }

  const current = stays.find((s) => s.discharged_at === null) ?? stays.at(-1)
  const currentBed = current ? beds.get(current.bed_id) : undefined
  const changes: ChangeRow[] = audits.flatMap((a) => describe(a.action, JSON.parse(a.data) as Record<string, unknown>).map((text) => ({ at: a.at, text, by: a.by })))

  return {
    id: p.id, historyNo: p.history_no, lastName: p.last_name, firstName: p.first_name, patronymic: p.patronymic, birthDate: p.birth_date,
    stay: current
      ? {
          id: current.id,
          bed: currentBed ? plainRef(currentBed) : null,
          state: current.discharged_at === null
            ? bedState({ inUse: true, hasAdmission: true, isolation: current.isolation === 1, plannedDischargeOn: current.planned_discharge_on }, today)
            : 'out',
          admittedAt: current.admitted_at, dischargedAt: current.discharged_at,
          plannedDischargeOn: current.planned_discharge_on, isolation: current.isolation === 1,
        }
      : null,
    events,
    doses: doses.map((d) => ({ id: d.id, at: d.given_at, drug: `${d.name}, ${d.detail}`, quantity: quantityText(d.quantity, d.unit), by: d.by })),
    doseCount: Number(doseCount.n),
    changes,
  }
}

/* ---------- changing ---------- */

type PersonFields = { lastName: string; firstName: string; patronymic: string | null; birthDate: string | null }

function diff<T extends Record<string, string | boolean | null>>(before: T, after: T): Change[] {
  return Object.keys(after).filter((k) => before[k] !== after[k]).map((k) => ({ field: k, from: before[k] ?? null, to: after[k] ?? null }))
}

const personOf = (p: { last_name: string; first_name: string; patronymic: string | null; birth_date: string | null }): PersonFields =>
  ({ lastName: p.last_name, firstName: p.first_name, patronymic: p.patronymic, birthDate: p.birth_date })

/** Admit to a free bed. A history number already on file re-admits that patient (and updates their details). */
export async function admit(
  db: Db,
  user: CurrentUser,
  input: PersonFields & { bedId: string; historyNo: string; isolation: boolean },
  now = new Date(),
) {
  const bed = await requireFreeBed(db, input.bedId)
  const at = now.toISOString()
  const known = await db.selectFrom('patients').selectAll().where('history_no', '=', input.historyNo).executeTakeFirst()
  if (known) {
    const open = await db.selectFrom('admissions').select('bed_id').where('patient_id', '=', known.id).where('discharged_at', 'is', null).executeTakeFirst()
    if (open) {
      const where = (await bedRefs(db)).get(open.bed_id)?.label ?? 'відділенні'
      throw new AppError(409, 'already_admitted', `${fullName(known.last_name, known.first_name)} уже лежить: ${where}.`, 'historyNo')
    }
  }

  const person: PersonFields = { lastName: input.lastName, firstName: input.firstName, patronymic: input.patronymic, birthDate: input.birthDate }
  const patientId: PatientId = known?.id ?? newId('patient')
  const admissionId: AdmissionId = newId('admission')
  const changes = known ? diff(personOf(known), person) : []

  try {
    await db.transaction().execute(async (trx) => {
      if (!known) {
        await trx.insertInto('patients').values({
          id: patientId, history_no: input.historyNo, last_name: person.lastName, first_name: person.firstName,
          patronymic: person.patronymic, birth_date: person.birthDate, fields: '{}', created_at: at,
        }).execute()
      } else if (changes.length) {
        await trx.updateTable('patients').set({ last_name: person.lastName, first_name: person.firstName, patronymic: person.patronymic, birth_date: person.birthDate })
          .where('id', '=', patientId).execute()
      }
      await trx.insertInto('admissions').values({
        id: admissionId, patient_id: patientId, bed_id: bed.id, admitted_at: at, discharged_at: null,
        planned_discharge_on: null, isolation: input.isolation ? 1 : 0, fields: '{}',
      }).execute()
    })
  } catch (error) {
    // Someone else took the bed between the check and the insert (one open stay per bed is a unique index).
    if (String(error).includes('UNIQUE')) throw new AppError(409, 'bed_taken', `${bed.label} уже зайняте. Оберіть інше.`, 'bedId')
    throw error
  }

  await audit(db, { userId: user.id, action: 'admit', object: 'patient', objectId: patientId, data: { admissionId, bed: bed.label, readmitted: Boolean(known) } })
  if (changes.length) await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: patientId, data: { changes } })
  return { patientId, admissionId, message: `Прийнято: ${shortName(person.lastName, person.firstName)}, ${bed.label}` }
}

/** Move a stay to another free bed. The stay keeps its id; the move is kept in `transfers`. */
export async function transfer(db: Db, user: CurrentUser, admissionId: string, bedId: string, now = new Date()) {
  const stay = await openStay(db, admissionId)
  if (stay.bed_id === bedId) throw new AppError(422, 'same_bed', 'Пацієнт уже на цьому ліжку. Оберіть інше.', 'bedId')
  const to = await requireFreeBed(db, bedId)
  const from = (await bedRefs(db)).get(stay.bed_id)
  try {
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('admissions').set({ bed_id: to.id }).where('id', '=', stay.id).execute()
      await trx.insertInto('transfers').values({
        id: newId('transfer'), admission_id: stay.id, from_bed_id: stay.bed_id, to_bed_id: to.id, moved_at: now.toISOString(), user_id: user.id as UserId,
      }).execute()
    })
  } catch (error) {
    if (String(error).includes('UNIQUE')) throw new AppError(409, 'bed_taken', `${to.label} уже зайняте. Оберіть інше.`, 'bedId')
    throw error
  }
  await audit(db, { userId: user.id, action: 'transfer', object: 'patient', objectId: stay.patient_id, data: { admissionId: stay.id, from: from?.code, to: to.code } })
  return { message: `Переведено: ${shortName(stay.last_name, stay.first_name)} → ${to.label}` }
}

/** End the stay now; the bed becomes free. Journal lines stay with the stay. */
export async function discharge(db: Db, user: CurrentUser, admissionId: string, now = new Date()) {
  const stay = await openStay(db, admissionId)
  await db.updateTable('admissions').set({ discharged_at: now.toISOString() }).where('id', '=', stay.id).execute()
  await audit(db, { userId: user.id, action: 'discharge', object: 'patient', objectId: stay.patient_id, data: { admissionId: stay.id } })
  return { message: `Виписано: ${shortName(stay.last_name, stay.first_name)}` }
}

/** Change the person's details. Every change is kept in the patient's history. */
export async function updatePatient(db: Db, user: CurrentUser, id: string, input: PersonFields) {
  const p = await db.selectFrom('patients').selectAll().where('id', '=', id as PatientId).executeTakeFirst()
  if (!p) throw notFound('Пацієнта')
  const changes = diff(personOf(p), input)
  if (changes.length) {
    await db.updateTable('patients').set({ last_name: input.lastName, first_name: input.firstName, patronymic: input.patronymic, birth_date: input.birthDate })
      .where('id', '=', p.id).execute()
    await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: p.id, data: { changes } })
  }
  return { message: 'Дані збережено' }
}

/** Change the stay: planned discharge day and isolation. */
export async function updateStay(db: Db, user: CurrentUser, admissionId: string, input: { plannedDischargeOn: string | null; isolation: boolean }) {
  const stay = await openStay(db, admissionId)
  const changes = diff({ plannedDischargeOn: stay.planned_discharge_on, isolation: stay.isolation === 1 }, input)
  if (changes.length) {
    await db.updateTable('admissions').set({ planned_discharge_on: input.plannedDischargeOn, isolation: input.isolation ? 1 : 0 }).where('id', '=', stay.id).execute()
    await audit(db, { userId: user.id, action: 'update', object: 'patient', objectId: stay.patient_id, data: { changes } })
  }
  return { message: 'Перебування збережено' }
}

