import type { BedLook } from '#shared/fields/types'
import type { Board, BedState, BoardRoom } from '#shared/types/board'
import { fullName, shortName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { brief, statusMap } from './statuses'

/** One place decides how a bed is drawn, so the board, list and map always agree. */
export function bedState(bed: { inUse: boolean; look: BedLook | null }): BedState {
  if (!bed.inUse) return 'closed'
  return bed.look ?? 'free'
}

export async function getBoard(db: Db): Promise<Board> {
  const ward = await db.selectFrom('wards').select(['id', 'name']).orderBy('name').executeTakeFirstOrThrow()
  const statuses = await statusMap(db)

  const rows = await db.selectFrom('rooms')
    .innerJoin('beds', 'beds.room_id', 'rooms.id')
    .leftJoin('admissions', (join) => join
      .onRef('admissions.bed_id', '=', 'beds.id')
      .on('admissions.discharged_at', 'is', null))
    .leftJoin('patients', 'patients.id', 'admissions.patient_id')
    .where('rooms.ward_id', '=', ward.id)
    .select([
      'rooms.id as roomId', 'rooms.name as roomName', 'rooms.kind as roomKind',
      'beds.id as bedId', 'beds.number as bedNumber', 'beds.in_use as inUse',
      'admissions.id as admissionId', 'admissions.status_id as statusId',
      'patients.id as patientId', 'patients.last_name as lastName', 'patients.first_name as firstName', 'patients.history_no as historyNo',
    ])
    .orderBy('rooms.sort').orderBy('beds.sort')
    .execute()

  const rooms = new Map<string, BoardRoom>()
  for (const row of rows) {
    let room = rooms.get(row.roomId)
    if (!room) {
      room = { id: row.roomId, name: row.roomName, kind: row.roomKind, beds: [], taken: 0, open: 0 }
      rooms.set(row.roomId, room)
    }
    const status = row.admissionId && row.statusId ? statuses.get(row.statusId) ?? null : null
    const state = bedState({ inUse: row.inUse === 1, look: row.admissionId ? status?.look ?? 'occupied' : null })
    const patient = row.patientId && row.lastName && row.firstName && row.historyNo
      ? { id: row.patientId, shortName: shortName(row.lastName, row.firstName), fullName: fullName(row.lastName, row.firstName), historyNo: row.historyNo }
      : null
    room.beds.push({ id: row.bedId, number: row.bedNumber, state, admissionId: row.admissionId, patient, status: status ? brief(status) : null })
    if (state !== 'closed') room.open += 1
    if (patient) room.taken += 1
  }

  const list = [...rooms.values()]
  return {
    ward,
    rooms: list,
    taken: list.reduce((sum, r) => sum + r.taken, 0),
    open: list.reduce((sum, r) => sum + r.open, 0),
  }
}
