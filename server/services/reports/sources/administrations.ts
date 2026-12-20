import { t } from '#shared/i18n'
import type { FieldValues } from '#shared/fields/types'
import { bedCode } from '#shared/utils/beds'
import { displayName, fullName } from '#shared/utils/names'
import { readFields } from '../../fields'
import { col, defineSource, fieldColumns, groupText, yesNo } from '../columns'

interface DoseRow {
  givenAt: string
  recordedAt: string
  quantity: number
  unit: string
  signer: string
  corrected: boolean
  reason: string | null
  patient: string
  historyNo: string
  patientFields: FieldValues
  stayFields: FieldValues
  bed: string
  drug: string
  drugFields: FieldValues
}

/** Write-offs: one row per dose in the journal, with its corrected quantity. */
export const administrations = defineSource<DoseRow>({
  about: 'one row per write-off',
  defaultColumns: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'drug.name', 'dose.quantity', 'dose.unit', 'dose.signer'],

  async rows(db, { start, end }) {
    const rows = await db.selectFrom('administrations as a')
      .innerJoin('admissions', 'admissions.id', 'a.admission_id')
      .innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .innerJoin('drugs', 'drugs.id', 'a.drug_id')
      .innerJoin('users', 'users.id', 'a.given_by')
      .innerJoin('beds', 'beds.id', 'a.bed_id')
      .innerJoin('rooms', 'rooms.id', 'beds.room_id')
      .select([
        'a.id', 'a.corrects_id', 'a.given_at', 'a.recorded_at', 'a.quantity', 'a.reason',
        'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields', 'admissions.fields as stayFields',
        'drugs.name as drug', 'drugs.unit', 'drugs.fields as drugFields', 'users.name as signer', 'rooms.name as room', 'beds.number as bedNumber',
      ])
      .where('a.given_at', '>=', start).where('a.given_at', '<', end)
      .orderBy('a.given_at').execute()
    // The journal is append-only; a report shows each dose once, with its corrected quantity.
    const fix = new Map(rows.filter((r) => r.corrects_id).map((r) => [r.corrects_id!, r]))
    const final = (r: (typeof rows)[number]) => { let x = r; for (let n = fix.get(x.id); n; n = fix.get(n.id)) x = n; return x }
    return rows.filter((r) => !r.corrects_id).map((r) => ({ r, f: final(r) })).filter(({ f }) => f.quantity > 0).map(({ r, f }) => ({
      givenAt: r.given_at, recordedAt: r.recorded_at, quantity: f.quantity, unit: r.unit, signer: displayName(r.signer), corrected: f !== r, reason: f !== r ? f.reason : null,
      patient: fullName(r.last_name, r.first_name), historyNo: r.history_no, patientFields: readFields(r.patientFields), stayFields: readFields(r.stayFields),
      bed: bedCode(r.room, r.bedNumber), drug: r.drug, drugFields: readFields(r.drugFields),
    }))
  },

  columns: (ctx) => [
    col<DoseRow>({ key: 'dose.givenAt', label: t('reports.columns.dose.givenAt'), group: groupText('dose'), kind: 'datetime', raw: (r) => r.givenAt, cell: (r) => r.givenAt }),
    col<DoseRow>({ key: 'dose.quantity', label: t('reports.columns.dose.quantity'), group: groupText('dose'), kind: 'number', summable: true, raw: (r) => r.quantity, cell: (r) => r.quantity }),
    col<DoseRow>({ key: 'dose.unit', label: t('reports.columns.dose.unit'), group: groupText('dose'), kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
    col<DoseRow>({ key: 'dose.signer', label: t('reports.columns.dose.signer'), group: groupText('dose'), kind: 'text', raw: (r) => r.signer, cell: (r) => r.signer }),
    col<DoseRow>({ key: 'dose.recordedAt', label: t('reports.columns.dose.recordedAt'), group: groupText('dose'), kind: 'datetime', raw: (r) => r.recordedAt, cell: (r) => r.recordedAt }),
    col<DoseRow>({ key: 'dose.corrected', label: t('reports.columns.dose.corrected'), group: groupText('dose'), kind: 'text', options: yesNo(), raw: (r) => String(r.corrected), cell: (r) => (r.corrected ? (r.reason ? t('reports.correctedBecause', { reason: r.reason }) : t('reports.yes')) : t('reports.no')) }),
    col<DoseRow>({ key: 'dose.bed', label: t('reports.columns.dose.bed'), group: groupText('dose'), kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<DoseRow>({ key: 'patient.name', label: t('reports.columns.patient.name'), group: groupText('patient'), kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<DoseRow>({ key: 'patient.historyNo', label: t('reports.columns.patient.historyNo'), group: groupText('patient'), kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<DoseRow>(ctx, 'patient', (r) => r.patientFields),
    ...fieldColumns<DoseRow>(ctx, 'admission', (r) => r.stayFields),
    col<DoseRow>({ key: 'drug.name', label: t('reports.columns.drug.name'), group: groupText('drug'), kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
    ...fieldColumns<DoseRow>(ctx, 'drug', (r) => r.drugFields),
  ],
})
