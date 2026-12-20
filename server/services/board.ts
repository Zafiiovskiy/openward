import type { BedLook } from '#shared/fields/types'
import type { Board, BedState, BoardRoom } from '#shared/types/board'
import type { FloorPlan, Rotation, RoomShape } from '#shared/types/ward'
import { fullName, shortName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { brief, statusMap } from './statuses'

/** One place decides how a bed is drawn, so the board, list and map always agree. */
export function bedState(bed: { inUse: boolean; look: BedLook | null }): BedState {
  if (!bed.inUse) return 'closed'
  return bed.look ?? 'free'
}

export async function getBoard(db: Db): Promise<Board> {
  const ward = await db.selectFrom('wards').select(['id', 'name', 'floor_plan']).orderBy('name').executeTakeFirstOrThrow()
  const statuses = await statusMap(db)

  // Rooms with no beds (a nurses' post, a treatment room) come too: the plan draws them; the rooms view and lists skip them.
  const rows = await db.selectFrom('rooms')
    .leftJoin('beds', (join) => join.onRef('beds.room_id', '=', 'rooms.id').on('beds.archived_at', 'is', null))
    .leftJoin('admissions', (join) => join
      .onRef('admissions.bed_id', '=', 'beds.id')
      .on('admissions.discharged_at', 'is', null))
    .leftJoin('patients', 'patients.id', 'admissions.patient_id')
    .where('rooms.ward_id', '=', ward.id)
    .where('rooms.archived_at', 'is', null)
    .select([
      'rooms.id as roomId', 'rooms.name as roomName', 'rooms.kind as roomKind', 'rooms.shape as roomShape',
      'beds.id as bedId', 'beds.number as bedNumber', 'beds.in_use as inUse', 'beds.x', 'beds.y', 'beds.rotation',
      'admissions.id as admissionId', 'admissions.status_id as statusId',
      'patients.id as patientId', 'patients.last_name as lastName', 'patients.first_name as firstName', 'patients.history_no as historyNo',
    ])
    .orderBy('rooms.sort').orderBy('beds.sort')
    .execute()

  const rooms = new Map<string, BoardRoom>()
  for (const row of rows) {
    let room = rooms.get(row.roomId)
    if (!room) {
      room = { id: row.roomId, name: row.roomName, kind: row.roomKind, shape: row.roomShape ? (JSON.parse(row.roomShape) as RoomShape) : null, beds: [], taken: 0, open: 0 }
      rooms.set(row.roomId, room)
    }
    if (!row.bedId || row.bedNumber === null) continue
    const status = row.admissionId && row.statusId ? statuses.get(row.statusId) ?? null : null
    const state = bedState({ inUse: row.inUse === 1, look: row.admissionId ? status?.look ?? 'occupied' : null })
    const patient = row.patientId && row.lastName && row.firstName && row.historyNo
      ? { id: row.patientId, shortName: shortName(row.lastName, row.firstName), fullName: fullName(row.lastName, row.firstName), historyNo: row.historyNo }
      : null
    const place = row.x !== null && row.y !== null ? { x: row.x, y: row.y, rotation: (row.rotation ?? 0) as Rotation } : null
    room.beds.push({ id: row.bedId, number: row.bedNumber, state, admissionId: row.admissionId, patient, status: status ? brief(status) : null, place })
    if (state !== 'closed') room.open += 1
    if (patient) room.taken += 1
  }

  const list = [...rooms.values()]
  return {
    ward: { id: ward.id, name: ward.name, floorPlan: ward.floor_plan ? (JSON.parse(ward.floor_plan) as FloorPlan) : null },
    rooms: list,
    taken: list.reduce((sum, r) => sum + r.taken, 0),
    open: list.reduce((sum, r) => sum + r.open, 0),
  }
}
