import type { FieldValues, StatusBrief } from '../fields/types'
import type { AdmissionId, BedId, PatientId } from '../ids'

/** A bed as records point at it: `code` «506-1», `label` «Палата 506, ліжко 1». */
export interface BedRef { id: BedId; roomName: string; number: number; code: string; label: string }

/** A row of the patient list: the patient with their open or latest stay. */
export interface PatientListRow {
  id: PatientId
  name: string
  historyNo: string
  admissionId: AdmissionId | null
  bed: BedRef | null
  admittedAt: string | null
  dischargedAt: string | null
  /** Whole days of that stay: 0 on the day of admission. */
  days: number | null
  status: StatusBrief | null
  /** The patient's and the stay's field values; the list shows the fields marked "show in list". */
  fields: FieldValues
  stayFields: FieldValues
  lastDose: { drug: string; quantity: string; at: string } | null
  /** `fields` and `stayFields` as people read them, computed ones included. */
  fieldsText: Record<string, string>
  stayFieldsText: Record<string, string>
}

/** A line of a stay's history or of a record's changes: when, what in words, who. */
export interface StayEvent { at: string; text: string; by: string | null }
/** A dose on the patient's page; `quantity` in words («2 ампули»). */
export interface DoseRow { id: string; at: string; drug: string; quantity: string; by: string }

/** Everything on a patient's page. */
export interface PatientDetail {
  id: PatientId
  historyNo: string
  lastName: string
  firstName: string
  /** Surname, first name and, when the clinic records it, the patronymic: how the patient's own page names them. */
  fullName: string
  fields: FieldValues
  /** The open stay, or the latest one; `bed` is where it is (or was, once it ended). */
  stay: {
    id: AdmissionId
    bed: BedRef | null
    admittedAt: string
    dischargedAt: string | null
    /** Whole days on the ward: 0 on the day of admission, counted to the discharge once it ended. */
    days: number
    status: StatusBrief | null
    /** Statuses this stay may move to next. */
    next: StatusBrief[]
    fields: FieldValues
    /** `fields` as people read them, computed ones included. */
    fieldsText: Record<string, string>
  } | null
  events: StayEvent[]
  /** The latest few doses, newest first; `doseCount` counts them all. */
  doses: DoseRow[]
  doseCount: number
  changes: StayEvent[]
  /** `fields` as people read them, computed ones included. */
  fieldsText: Record<string, string>
}

/** A patient found by history number while admitting. */
export interface KnownPatient {
  lastName: string
  firstName: string
  fields: FieldValues
  bed: BedRef | null
}

/** What a history number means while admitting: the patient on file, and when they are on the ward now, the words admitting them would be refused with. */
export interface HistoryLookup {
  patient: KnownPatient | null
  alreadyIn: string | null
}

/** Where a stay can be moved: free beds, and beds whose patient it can change places with (`swap: true`), in board order. */
export interface TransferOptions {
  free: BedRef[]
  swappable: { bed: BedRef; admissionId: AdmissionId; patient: string }[]
}
