import type { AdmissionId, BedId, PatientId, RoomId, WardId } from '../ids'
import type { StatusBrief } from '../fields/types'

/**
 * How a bed is drawn. Free and closed come from the bed; the others from the stay's status
 * (its `look`). The words always come from the status label, never colour alone.
 */
export type BedState = 'occupied' | 'isolation' | 'leaving' | 'free' | 'closed'

export type RoomKind = 'ward_room' | 'box'

export interface BoardPatient {
  id: PatientId
  shortName: string
  fullName: string
  historyNo: string
}

export interface BoardBed {
  id: BedId
  number: number
  state: BedState
  admissionId: AdmissionId | null
  patient: BoardPatient | null
  status: StatusBrief | null
}

export interface BoardRoom {
  id: RoomId
  name: string
  kind: RoomKind
  beds: BoardBed[]
  taken: number
  open: number
}

export interface Board {
  ward: { id: WardId; name: string }
  rooms: BoardRoom[]
  taken: number
  open: number
}
