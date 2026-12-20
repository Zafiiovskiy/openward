import type { Board, BoardRoom } from '#shared/types/board'
import type { FloorPlan, RoomShape } from '#shared/types/ward'
import { bedState } from '#shared/utils/beds'
import { fullName, shortName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { brief, nextSteps, statusMap } from './statuses'
import { placeOf, theWard } from './ward'
import { parseJson } from '../utils/json'

/** The bed board now: every room in order with its beds, who lies in each and the stay's status, and how many beds are taken and open (not closed). */
export async function getBoard(db: Db): Promise<Board> {
  const ward = await theWard(db)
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
      room = { id: row.roomId, name: row.roomName, kind: row.roomKind, shape: parseJson<RoomShape | null>(row.roomShape, null), beds: [], taken: 0, open: 0 }
      rooms.set(row.roomId, room)
    }
    if (!row.bedId || row.bedNumber === null) continue
    const status = row.admissionId && row.statusId ? statuses.get(row.statusId) ?? null : null
    const state = bedState({ inUse: row.inUse === 1, occupied: Boolean(row.admissionId), look: status?.look })
    const patient = row.patientId && row.lastName && row.firstName && row.historyNo
      ? { id: row.patientId, shortName: shortName(row.lastName, row.firstName), fullName: fullName(row.lastName, row.firstName), historyNo: row.historyNo }
      : null
    room.beds.push({ id: row.bedId, number: row.bedNumber, state, admissionId: row.admissionId, patient, status: status ? brief(status) : null, next: status ? nextSteps(status, statuses.values()) : [], place: placeOf(row) })
    if (state !== 'closed') room.open += 1
    if (patient) room.taken += 1
  }

  const list = [...rooms.values()]
  return {
    ward: { id: ward.id, name: ward.name, floorPlan: parseJson<FloorPlan | null>(ward.floor_plan, null) },
    rooms: list,
    taken: list.reduce((sum, r) => sum + r.taken, 0),
    open: list.reduce((sum, r) => sum + r.open, 0),
  }
}
