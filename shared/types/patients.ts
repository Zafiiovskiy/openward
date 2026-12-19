import type { FieldValues, StatusBrief } from '../fields/types'
import type { AdmissionId, BedId, PatientId } from '../ids'

export interface BedRef { id: BedId; roomName: string; number: number; code: string; label: string }

export interface PatientListRow {
  id: PatientId
  name: string
  historyNo: string
  admissionId: AdmissionId | null
  bed: BedRef | null
  admittedAt: string | null
  dischargedAt: string | null
  status: StatusBrief | null
  /** The patient's and the stay's field values; the list shows the fields marked "show in list". */
  fields: FieldValues
  stayFields: FieldValues
  lastDose: { drug: string; quantity: string; at: string } | null
}

export interface StayEvent { at: string; text: string; by: string | null }
export interface DoseRow { id: string; at: string; drug: string; quantity: string; by: string }
export interface ChangeRow { at: string; text: string; by: string | null }

export interface PatientDetail {
  id: PatientId
  historyNo: string
  lastName: string
  firstName: string
  fields: FieldValues
  /** The open stay, or the latest one; `bed` is where it is (or was, once it ended). */
  stay: {
    id: AdmissionId
    bed: BedRef | null
    admittedAt: string
    dischargedAt: string | null
    status: StatusBrief | null
    /** Statuses this stay may move to next. */
    next: StatusBrief[]
    fields: FieldValues
  } | null
  events: StayEvent[]
  doses: DoseRow[]
  doseCount: number
  changes: ChangeRow[]
}

/** A patient found by history number while admitting. */
export interface KnownPatient {
  lastName: string
  firstName: string
  fields: FieldValues
  bed: BedRef | null
}
