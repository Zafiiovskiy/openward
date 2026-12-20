import type { z } from 'zod'
import { t } from '#shared/i18n'
import { newId, type BedId, type RoomId, type WardId } from '#shared/ids'
import type { RoomKind } from '#shared/types/board'
import { updateRoomInput, type LayoutInput, type roomPatch } from '#shared/schemas/ward'
import type { BedPlace, BedsOf, FloorPlan, LayoutWarning, PlanLayout, Rotation, RoomShape, WardInfo, WardSetup } from '#shared/types/ward'
import { bedLabel } from '#shared/utils/beds'
import { autoLayout } from '#shared/utils/layout'
import { floorOf, layoutIssues, placeBed } from '#shared/utils/plan'
import type { Db } from '../db/client'
import type { Actor } from './audit'
import { audit } from './audit'
import { AppError, ValidationError, applyPatch, fullOrder, notFound } from './errors'
import { parseJson } from '../utils/json'
import type { Reply, Saved } from '#shared/types/reply'

/**
 * Setting up the ward: rooms, beds and the floor plan. Every change here is also an API call,
 * so a hospital manager (or an agent through MCP) can set a ward up without the screens.
 * Rooms and beds are archived, never deleted: stays and the journal point at them.
 */

/** The one ward this install runs (its row as stored). */
export async function theWard(db: Db) {
  return db.selectFrom('wards').selectAll().orderBy('name').executeTakeFirstOrThrow()
}

/**
 * Where a bed stands on the plan, from its row's columns.
 * @param row the bed's `x`, `y` and `rotation` as stored
 * @returns its place, or null while it isn't placed
 */
export const placeOf = (row: { x: number | null; y: number | null; rotation: number | null }): BedPlace | null =>
  row.x !== null && row.y !== null ? { x: row.x, y: row.y, rotation: (row.rotation ?? 0) as Rotation } : null

/** The whole ward for settings and the plan editor, archived rooms and beds included. */
export async function getWard(db: Db): Promise<WardSetup> {
  const ward = await theWard(db)
  const [rooms, beds, open] = await Promise.all([
    db.selectFrom('rooms').selectAll().where('ward_id', '=', ward.id).orderBy('sort').execute(),
    db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id').selectAll('beds').where('rooms.ward_id', '=', ward.id).orderBy('beds.sort').execute(),
    db.selectFrom('admissions').select('bed_id').where('discharged_at', 'is', null).execute(),
  ])
  const occupied = new Set(open.map((o) => o.bed_id))
  return {
    id: ward.id, name: ward.name, floorPlan: parseJson<FloorPlan | null>(ward.floor_plan, null),
    rooms: rooms.map((r) => ({
      id: r.id, name: r.name, kind: r.kind, sort: r.sort, archived: r.archived_at !== null, shape: parseJson<RoomShape | null>(r.shape, null),
      beds: beds.filter((b) => b.room_id === r.id).map((b) => ({
        id: b.id, number: b.number, inUse: b.in_use === 1, archived: b.archived_at !== null, occupied: occupied.has(b.id),
        place: placeOf(b),
      })),
    })),
    hospital: hospitalOf(ward.fields),
  }
}

/** The hospital's name kept in the ward's `fields` column, or null. */
function hospitalOf(fieldsJson: string): string | null {
  const fields = parseJson<Record<string, unknown>>(fieldsJson, {})
  return typeof fields['hospital'] === 'string' ? fields['hospital'] : null
}

/** The ward's name and its hospital's, for headers of printed journals and reports. */
export async function wardInfo(db: Db): Promise<WardInfo> {
  const ward = await theWard(db)
  return { name: ward.name, hospital: hospitalOf(ward.fields) }
}

/**
 * Names the ward and its hospital.
 * @param hospital left out keeps the hospital's name; null clears it
 */
export async function renameWard(db: Db, user: Actor, name: string, hospital?: string | null): Promise<Reply> {
  const ward = await theWard(db)
  const fields = { ...parseJson<Record<string, unknown>>(ward.fields, {}), ...(hospital !== undefined ? { hospital } : {}) }
  await db.updateTable('wards').set({ name, fields: JSON.stringify(fields) }).where('id', '=', ward.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'ward', objectId: ward.id, data: { name, hospital } })
  return { message: t('plan.ward.saved') }
}

async function requireRoom(db: Db, id: string) {
  const room = await db.selectFrom('rooms').selectAll().where('id', '=', id as RoomId).executeTakeFirst()
  if (!room) throw notFound(t('plan.nouns.room'))
  return room
}
async function uniqueName(db: Db, wardId: WardId, name: string, except?: string) {
  const same = await db.selectFrom('rooms').select('id').where('ward_id', '=', wardId).where('name', '=', name).where('archived_at', 'is', null).executeTakeFirst()
  if (same && same.id !== except) throw new AppError(409, 'name_taken', t('plan.rooms.nameTaken', { room: name }), 'name')
}

/**
 * Add a room with its beds numbered from 1. It appears in the rooms view at once; on the plan once placed.
 * @throws AppError 409 `name_taken` for the name of another active room
 */
export async function createRoom(db: Db, user: Actor, input: { name: string; kind: RoomKind; beds: number }): Promise<Saved<{ id: string }>> {
  const ward = await theWard(db)
  await uniqueName(db, ward.id, input.name)
  const last = await db.selectFrom('rooms').select((eb) => eb.fn.max('sort').as('sort')).where('ward_id', '=', ward.id).executeTakeFirst()
  const id = newId('room')
  await db.transaction().execute(async (trx) => {
    await trx.insertInto('rooms').values({ id, ward_id: ward.id, name: input.name, kind: input.kind, sort: Number(last?.sort ?? -1) + 1, shape: null, fields: '{}', archived_at: null }).execute()
    for (let i = 0; i < input.beds; i++) {
      await trx.insertInto('beds').values({ id: newId('bed'), room_id: id, number: i + 1, sort: i, in_use: 1, x: null, y: null, rotation: null, fields: '{}', archived_at: null }).execute()
    }
  })
  await audit(db, { userId: user.id, action: 'create', object: 'room', objectId: id, data: { name: input.name, beds: input.beds } })
  return { id: id as string, message: t('plan.rooms.added', { room: input.name }) }
}

/**
 * Rename a room or change its kind: only what the patch sends. Its shape and beds stay.
 * @throws AppError 404, 409 `name_taken`
 */
export async function updateRoom(db: Db, user: Actor, id: string, patch: z.input<typeof roomPatch>) {
  const room = await requireRoom(db, id)
  const input = applyPatch(updateRoomInput, { name: room.name, kind: room.kind }, patch)
  await uniqueName(db, room.ward_id, input.name, room.id)
  await db.updateTable('rooms').set({ name: input.name, kind: input.kind }).where('id', '=', room.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'room', objectId: room.id, data: input })
  return { message: t('plan.rooms.saved', { room: input.name }) }
}

async function openStaysIn(db: Db, bedIds: string[]) {
  if (!bedIds.length) return 0
  const r = await db.selectFrom('admissions').select((eb) => eb.fn.countAll<number>().as('n')).where('bed_id', 'in', bedIds as BedId[]).where('discharged_at', 'is', null).executeTakeFirstOrThrow()
  return Number(r.n)
}

/**
 * Archive a room (and its beds) once nobody lies there; bring it back the same way.
 * @throws AppError 409 `room_in_use` while a patient lies there, 409 `name_taken` when restoring a name another room now has
 */
export async function setRoomArchived(db: Db, user: Actor, id: string, archived: boolean) {
  const room = await requireRoom(db, id)
  const beds = await db.selectFrom('beds').select('id').where('room_id', '=', room.id).execute()
  if (archived && (await openStaysIn(db, beds.map((b) => b.id)))) throw new AppError(409, 'room_in_use', t('plan.rooms.inUse', { room: room.name }))
  if (!archived) await uniqueName(db, room.ward_id, room.name, room.id)
  const at = archived ? new Date().toISOString() : null
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('rooms').set({ archived_at: at }).where('id', '=', room.id).execute()
    await trx.updateTable('beds').set({ archived_at: at }).where('room_id', '=', room.id).execute()
  })
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'room', objectId: room.id, data: { name: room.name } })
  return { message: t(archived ? 'plan.rooms.archived' : 'plan.rooms.restored', { room: room.name }) }
}

/** Set the order of rooms on the board and in lists: the ids sent first, every other room after them in its old order. */
export async function reorderRooms(db: Db, user: Actor, sent: string[]): Promise<Reply> {
  const ids = fullOrder((await getWard(db)).rooms.map((r) => r.id as string), sent)
  await db.transaction().execute(async (trx) => {
    for (const [i, id] of ids.entries()) await trx.updateTable('rooms').set({ sort: i }).where('id', '=', id as RoomId).execute()
  })
  await audit(db, { userId: user.id, action: 'reorder', object: 'room', objectId: 'all' })
  return { message: t('plan.rooms.orderSaved') }
}

/**
 * Add beds to a room, numbered after the last one. On the plan each goes to the end of the
 * room's row of beds; a full room grows by a bed and moves the rooms beside it along.
 * Numbers are never reused, archived beds included.
 * @returns `{ message, beds }`: the new beds with their number and place
 * @throws AppError 409 `room_archived`
 */
export async function addBeds(db: Db, user: Actor, roomId: string, count: number) {
  const room = await requireRoom(db, roomId)
  if (room.archived_at) throw new AppError(409, 'room_archived', t('plan.rooms.isArchived'))
  const beds = await db.selectFrom('beds').select(['number', 'sort']).where('room_id', '=', room.id).execute()
  const start = Math.max(0, ...beds.map((b) => b.number))
  const sort = Math.max(-1, ...beds.map((b) => b.sort))
  const ids = Array.from({ length: count }, () => newId('bed'))

  const ward = await getWard(db)
  const live = ward.rooms.filter((r) => !r.archived)
  const before: PlanLayout = {
    floorPlan: ward.floorPlan ?? { width: 0, height: 0 },
    rooms: Object.fromEntries(live.map((r) => [r.id, r.shape])),
    beds: Object.fromEntries(live.flatMap((r) => r.beds.filter((b) => !b.archived).map((b) => [b.id, b.place]))),
  }
  const bedsOf: BedsOf = Object.fromEntries(live.map((r) => [r.id, r.beds.filter((b) => !b.archived).map((b) => b.id as string)]))
  let after = before
  if (before.rooms[room.id]) for (const id of ids) {
    bedsOf[room.id] = [...(bedsOf[room.id] ?? []), id]
    after = placeBed({ ...after, beds: { ...after.beds, [id]: null } }, bedsOf, room.id, id)
  }

  await db.transaction().execute(async (trx) => {
    for (const [i, id] of ids.entries()) {
      const place = after.beds[id]
      await trx.insertInto('beds').values({
        id, room_id: room.id, number: start + i + 1, sort: sort + 1 + i, in_use: 1,
        x: place?.x ?? null, y: place?.y ?? null, rotation: place?.rotation ?? null, fields: '{}', archived_at: null,
      }).execute()
    }
    if (after === before) return
    for (const [id, shape] of Object.entries(after.rooms)) {
      if (shape && JSON.stringify(shape) !== JSON.stringify(before.rooms[id])) await trx.updateTable('rooms').set({ shape: JSON.stringify(shape) }).where('id', '=', id as RoomId).execute()
    }
    for (const [id, place] of Object.entries(after.beds)) {
      if (place && !ids.includes(id as BedId) && JSON.stringify(place) !== JSON.stringify(before.beds[id])) await trx.updateTable('beds').set({ x: place.x, y: place.y, rotation: place.rotation }).where('id', '=', id as BedId).execute()
    }
    if (ward.floorPlan) await trx.updateTable('wards').set({ floor_plan: JSON.stringify(floorOf(after.rooms)) }).where('id', '=', ward.id).execute()
  })
  await audit(db, { userId: user.id, action: 'add_beds', object: 'room', objectId: room.id, data: { count } })
  // The new beds, so a caller (an agent) can place or close them without reading the ward again.
  const added = ids.map((id, i) => ({ id: id as string, number: start + i + 1, place: after.beds[id] ?? null }))
  return { message: t('plan.rooms.bedsAdded', { room: room.name, count }), beds: added }
}

async function requireBed(db: Db, id: string) {
  const bed = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'beds.archived_at', 'rooms.name as room']).where('beds.id', '=', id as BedId).executeTakeFirst()
  if (!bed) throw notFound(t('plan.nouns.bed'))
  return bed
}

/**
 * Close a bed for a while (repair, cleaning) or open it again. A bed with a patient stays open.
 * @param reason why it is closed, kept in the action log
 * @throws AppError 409 `bed_occupied`
 */
export async function setBedInUse(db: Db, user: Actor, id: string, inUse: boolean, reason: string | null) {
  const bed = await requireBed(db, id)
  if (!inUse && (await openStaysIn(db, [bed.id]))) throw new AppError(409, 'bed_occupied', t('plan.beds.occupied'))
  await db.updateTable('beds').set({ in_use: inUse ? 1 : 0 }).where('id', '=', bed.id).execute()
  await audit(db, { userId: user.id, action: inUse ? 'open' : 'close', object: 'bed', objectId: bed.id, data: { reason } })
  return { message: t(inUse ? 'plan.beds.opened' : 'plan.beds.closed', { bed: bedLabel(bed.room, bed.number) }) }
}

/**
 * Remove a bed for good (archived) or bring it back. Other beds keep their numbers.
 * @throws AppError 409 `bed_occupied`
 */
export async function setBedArchived(db: Db, user: Actor, id: string, archived: boolean) {
  const bed = await requireBed(db, id)
  if (archived && (await openStaysIn(db, [bed.id]))) throw new AppError(409, 'bed_occupied', t('plan.beds.occupied'))
  await db.updateTable('beds').set({ archived_at: archived ? new Date().toISOString() : null }).where('id', '=', bed.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'bed', objectId: bed.id })
  return { message: t(archived ? 'plan.beds.archived' : 'plan.beds.restored', { bed: bedLabel(bed.room, bed.number) }) }
}

/* ---------- the plan ---------- */

/**
 * Save the whole layout at once. An impossible layout is refused with the place that is wrong:
 * a room off the floor or over another room, a bed through a wall or over another bed, a door
 * longer than its wall. Things worth a look (a bed in a doorway, a room without a door) are
 * saved and returned as warnings. Only the rooms and beds sent change.
 * @throws AppError 404 for a room or bed the ward hasn't, 422 `invalid_input` with every place that is wrong
 */
export async function saveLayout(db: Db, user: Actor, input: LayoutInput): Promise<{ message: string; warnings: LayoutWarning[] }> {
  const ward = await getWard(db)
  const shapes = new Map(ward.rooms.map((r) => [r.id as string, r.shape]))
  for (const r of input.rooms) { if (!shapes.has(r.id)) throw notFound(t('plan.nouns.room')); shapes.set(r.id, r.shape) }
  const places = new Map(ward.rooms.flatMap((r) => r.beds.map((b) => [b.id as string, b.place] as const)))
  for (const b of input.beds) { if (!places.has(b.id)) throw notFound(t('plan.nouns.bed')); places.set(b.id, b.place) }

  const { errors, warnings } = layoutIssues(ward.rooms.filter((r) => !r.archived).map((r) => ({
    id: r.id, name: r.name, shape: shapes.get(r.id) ?? null,
    beds: r.beds.filter((b) => !b.archived).map((b) => ({ id: b.id, number: b.number, place: places.get(b.id) ?? null })),
  })), input.floorPlan)
  if (errors.length) throw new ValidationError(errors)

  await db.transaction().execute(async (trx) => {
    await trx.updateTable('wards').set({ floor_plan: JSON.stringify(input.floorPlan) }).where('id', '=', ward.id).execute()
    for (const r of input.rooms) await trx.updateTable('rooms').set({ shape: r.shape ? JSON.stringify(r.shape) : null }).where('id', '=', r.id as RoomId).execute()
    for (const b of input.beds) await trx.updateTable('beds').set({ x: b.place?.x ?? null, y: b.place?.y ?? null, rotation: b.place?.rotation ?? null }).where('id', '=', b.id as BedId).execute()
  })
  await audit(db, { userId: user.id, action: 'layout', object: 'ward', objectId: ward.id, data: { rooms: input.rooms.length, beds: input.beds.length } })
  return { message: t('plan.rules.saved'), warnings }
}

/** A suggested first layout for the current rooms and beds; not saved until `saveLayout`. */
export async function suggestLayout(db: Db): Promise<LayoutInput> {
  const ward = await getWard(db)
  const live = ward.rooms.filter((r) => !r.archived)
  const auto = autoLayout(live.map((r) => ({ id: r.id, beds: r.beds.filter((b) => !b.archived).map((b) => b.id) })))
  return { floorPlan: auto.floorPlan, rooms: auto.rooms, beds: auto.beds }
}
