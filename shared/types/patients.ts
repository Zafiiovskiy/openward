import type { AdmissionId, BedId, PatientId } from '../ids'
import type { BedState } from './board'

export interface BedRef { id: BedId; roomName: string; number: number; code: string; label: string }

export interface PatientListRow {
  id: PatientId
  name: string
  historyNo: string
  birthDate: string | null
  admissionId: AdmissionId | null
  bed: BedRef | null
  admittedAt: string | null
  dischargedAt: string | null
  state: BedState | 'out'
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
  patronymic: string | null
  birthDate: string | null
  /** The open stay, or the latest one; `bed` is where it is (or was, once discharged). */
  stay: {
    id: AdmissionId
    bed: BedRef | null
    state: BedState | 'out'
    admittedAt: string
    dischargedAt: string | null
    plannedDischargeOn: string | null
    isolation: boolean
  } | null
  events: StayEvent[]
  doses: DoseRow[]
  doseCount: number
  changes: ChangeRow[]
}

/** A patient found by history number while admitting. */
export interface KnownPatient {
  id: PatientId
  lastName: string
  firstName: string
  patronymic: string | null
  birthDate: string | null
  bed: BedRef | null
}
