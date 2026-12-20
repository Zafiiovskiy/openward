import { t } from '#shared/i18n'
import type { FieldValues } from '#shared/fields/types'
import { bedCode } from '#shared/utils/beds'
import { stayDays } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import { readFields } from '../../fields'
import { listStatuses } from '../../statuses'
import { col, defineSource, fieldColumns, groupText } from '../columns'

interface StayRow { patient: string; historyNo: string; patientFields: FieldValues; stayFields: FieldValues; admittedAt: string; endedAt: string | null; status: string; statusKey: string; bed: string; days: number; doses: number }

/**
 * A stay's whole days as a report for a period sees them: up to its discharge, the period's end or
 * now, whichever comes first, so a past period's report reads the same every day.
 * @param periodEnd the instant the period ends (exclusive)
 */
export function stayDaysInPeriod(admittedAt: string, dischargedAt: string | null, periodEnd: string, now: Date): number {
  const until = Math.min(Date.parse(periodEnd), now.getTime(), dischargedAt ? Date.parse(dischargedAt) : Infinity)
  return stayDays(admittedAt, null, new Date(until))
}

/** Stays: one row per stay that was open at some point in the period. */
export const stays = defineSource<StayRow>({
  about: 'one row per stay in the period',
  defaultColumns: ['patient.name', 'patient.historyNo', 'stay.admittedAt', 'stay.endedAt', 'stay.status'],

  async rows(db, { start, end }, now) {
    const [rows, statuses, doses] = await Promise.all([
      db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
        .innerJoin('beds', 'beds.id', 'admissions.bed_id').innerJoin('rooms', 'rooms.id', 'beds.room_id')
        .select(['admissions.id', 'admissions.admitted_at', 'admissions.discharged_at', 'admissions.status_id', 'admissions.fields as stayFields',
          'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields', 'rooms.name as room', 'beds.number as bedNumber'])
        .where('admissions.admitted_at', '<', end)
        .where((eb) => eb.or([eb('admissions.discharged_at', 'is', null), eb('admissions.discharged_at', '>=', start)]))
        .orderBy('admissions.admitted_at').execute(),
      listStatuses(db),
      db.selectFrom('administrations').select(['admission_id', 'corrects_id']).where('given_at', '>=', start).where('given_at', '<', end).execute(),
    ])
    const byId = new Map(statuses.map((s) => [s.id, s]))
    const count = new Map<string, number>()
    for (const d of doses) if (!d.corrects_id) count.set(d.admission_id, (count.get(d.admission_id) ?? 0) + 1)
    return rows.map((s) => ({
      patient: fullName(s.last_name, s.first_name), historyNo: s.history_no, patientFields: readFields(s.patientFields), stayFields: readFields(s.stayFields),
      admittedAt: s.admitted_at, endedAt: s.discharged_at, status: byId.get(s.status_id)?.label ?? '', statusKey: byId.get(s.status_id)?.key ?? '', bed: bedCode(s.room, s.bedNumber),
      days: stayDaysInPeriod(s.admitted_at, s.discharged_at, end, now),
      doses: count.get(s.id) ?? 0,
    }))
  },

  columns: (ctx) => [
    col<StayRow>({ key: 'patient.name', label: t('reports.columns.patient.name'), group: groupText('patient'), kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<StayRow>({ key: 'patient.historyNo', label: t('reports.columns.patient.historyNo'), group: groupText('patient'), kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<StayRow>(ctx, 'patient', (r) => r.patientFields),
    col<StayRow>({ key: 'stay.admittedAt', label: t('reports.columns.stay.admittedAt'), group: groupText('stay'), kind: 'datetime', raw: (r) => r.admittedAt, cell: (r) => r.admittedAt }),
    col<StayRow>({ key: 'stay.endedAt', label: t('reports.columns.stay.endedAt'), group: groupText('stay'), kind: 'datetime', raw: (r) => r.endedAt, cell: (r) => r.endedAt }),
    // Filtered by key, like every other status tool; shown by label.
    col<StayRow>({ key: 'stay.status', label: t('reports.columns.stay.status'), group: groupText('stay'), kind: 'text', options: ctx.statuses, raw: (r) => r.statusKey, cell: (r) => r.status }),
    col<StayRow>({ key: 'stay.bed', label: t('reports.columns.stay.bed'), group: groupText('stay'), kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<StayRow>({ key: 'stay.days', label: t('reports.columns.stay.days'), group: groupText('stay'), kind: 'number', raw: (r) => r.days, cell: (r) => r.days }),
    col<StayRow>({ key: 'stay.doses', label: t('reports.columns.stay.doses'), group: groupText('stay'), kind: 'number', summable: true, raw: (r) => r.doses, cell: (r) => r.doses }),
    ...fieldColumns<StayRow>(ctx, 'admission', (r) => r.stayFields),
  ],
})
