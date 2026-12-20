import type { AdmissionId, BedId, PatientId, RoomId, WardId } from '../ids'
import type { StatusBrief } from '../fields/types'
import type { BedPlace, FloorPlan, RoomShape } from './ward'

/**
 * How a bed is drawn. Free and closed come from the bed; the others from the stay's status
 * (its `look`). The words always come from the status label, never colour alone.
 */
export type BedState = 'occupied' | 'isolation' | 'leaving' | 'free' | 'closed'

/** A room for the ward's patients, or an isolation box. */
export const ROOM_KINDS = ['ward_room', 'box'] as const
/** A ward room or an isolation box. */
export type RoomKind = (typeof ROOM_KINDS)[number]

/** The patient in a bed, as the board names them. */
export interface BoardPatient {
  id: PatientId
  shortName: string
  fullName: string
  historyNo: string
}

/** A bed on the board: how it is drawn, and the stay on it. */
export interface BoardBed {
  id: BedId
  number: number
  state: BedState
  admissionId: AdmissionId | null
  patient: BoardPatient | null
  status: StatusBrief | null
  /** The statuses the stay may move to now, as on the patient's page; none for a free or closed bed. */
  next: StatusBrief[]
  /** Where it stands in its room on the floor plan; null until placed. */
  place: BedPlace | null
}

/** A room on the board: `taken` counts beds with a patient, `open` beds in use (not closed). */
export interface BoardRoom {
  id: RoomId
  name: string
  kind: RoomKind
  shape: RoomShape | null
  beds: BoardBed[]
  taken: number
  open: number
}

/** The bed board: every room with its beds; `taken` and `open` add up the rooms'. */
export interface Board {
  ward: { id: WardId; name: string; floorPlan: FloorPlan | null }
  rooms: BoardRoom[]
  taken: number
  open: number
}
