import { newId, type BedId, type RoomId, type WardId } from '#shared/ids'
import type { RoomKind } from '#shared/types/board'
import type { LayoutInput } from '#shared/schemas/ward'
import { footprint, type FloorPlan, type LayoutWarning, type Rotation, type RoomShape, type WardSetup } from '#shared/types/ward'
import { autoLayout, bedFits, bedSlots, edgeLength, overlaps } from '#shared/utils/layout'
import type { Db } from '../db/client'
import type { Actor } from './audit'
import { audit } from './audit'
import { AppError, ValidationError, notFound } from './errors'

/**
 * Setting up the ward: rooms, beds and the floor plan. Every change here is also an API call,
 * so a hospital manager (or an agent through MCP) can set a ward up without the screens.
 * Rooms and beds are archived, never deleted: stays and the journal point at them.
 */

async function theWard(db: Db) {
  return db.selectFrom('wards').selectAll().orderBy('name').executeTakeFirstOrThrow()
}

const parse = <T>(text: string | null): T | null => (text ? (JSON.parse(text) as T) : null)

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
    id: ward.id, name: ward.name, floorPlan: parse<FloorPlan>(ward.floor_plan),
    rooms: rooms.map((r) => ({
      id: r.id, name: r.name, kind: r.kind, sort: r.sort, archived: r.archived_at !== null, shape: parse<RoomShape>(r.shape),
      beds: beds.filter((b) => b.room_id === r.id).map((b) => ({
        id: b.id, number: b.number, inUse: b.in_use === 1, archived: b.archived_at !== null, occupied: occupied.has(b.id),
        place: b.x !== null && b.y !== null ? { x: b.x, y: b.y, rotation: (b.rotation ?? 0) as Rotation } : null,
      })),
    })),
  }
}

/** The ward's name and its hospital's, for headers of printed journals and reports. */
export async function wardInfo(db: Db): Promise<{ name: string; hospital: string | null }> {
  const ward = await theWard(db)
  const fields = parse<Record<string, unknown>>(ward.fields) ?? {}
  return { name: ward.name, hospital: typeof fields['hospital'] === 'string' ? fields['hospital'] : null }
}

export async function renameWard(db: Db, user: Actor, name: string, hospital?: string | null) {
  const ward = await theWard(db)
  const fields = { ...(parse<Record<string, unknown>>(ward.fields) ?? {}), ...(hospital !== undefined ? { hospital } : {}) }
  await db.updateTable('wards').set({ name, fields: JSON.stringify(fields) }).where('id', '=', ward.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'ward', objectId: ward.id, data: { name, hospital } })
  return { message: 'Дані відділення збережено' }
}

async function requireRoom(db: Db, id: string) {
  const room = await db.selectFrom('rooms').selectAll().where('id', '=', id as RoomId).executeTakeFirst()
  if (!room) throw notFound('Палату')
  return room
}
async function uniqueName(db: Db, wardId: WardId, name: string, except?: string) {
  const same = await db.selectFrom('rooms').select('id').where('ward_id', '=', wardId).where('name', '=', name).where('archived_at', 'is', null).executeTakeFirst()
  if (same && same.id !== except) throw new AppError(409, 'name_taken', `Палата «${name}» уже є.`, 'name')
}

/** Add a room with its beds numbered from 1. It appears in the rooms view at once; on the plan once placed. */
export async function createRoom(db: Db, user: Actor, input: { name: string; kind: RoomKind; beds: number }) {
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
  return { id: id as string, message: `Палату додано: ${input.name}` }
}

export async function updateRoom(db: Db, user: Actor, id: string, input: { name: string; kind: RoomKind }) {
  const room = await requireRoom(db, id)
  await uniqueName(db, room.ward_id, input.name, room.id)
  await db.updateTable('rooms').set({ name: input.name, kind: input.kind }).where('id', '=', room.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'room', objectId: room.id, data: input })
  return { message: `Палату збережено: ${input.name}` }
}

async function openStaysIn(db: Db, bedIds: string[]) {
  if (!bedIds.length) return 0
  const r = await db.selectFrom('admissions').select((eb) => eb.fn.countAll<number>().as('n')).where('bed_id', 'in', bedIds as BedId[]).where('discharged_at', 'is', null).executeTakeFirstOrThrow()
  return Number(r.n)
}

/** Archive a room (and its beds) once nobody lies there; bring it back the same way. */
export async function setRoomArchived(db: Db, user: Actor, id: string, archived: boolean) {
  const room = await requireRoom(db, id)
  const beds = await db.selectFrom('beds').select('id').where('room_id', '=', room.id).execute()
  if (archived && (await openStaysIn(db, beds.map((b) => b.id)))) throw new AppError(409, 'room_in_use', `У «${room.name}» зараз лежать пацієнти. Спершу переведіть або випишіть їх.`)
  if (!archived) await uniqueName(db, room.ward_id, room.name, room.id)
  const at = archived ? new Date().toISOString() : null
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('rooms').set({ archived_at: at }).where('id', '=', room.id).execute()
    await trx.updateTable('beds').set({ archived_at: at }).where('room_id', '=', room.id).execute()
  })
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'room', objectId: room.id, data: { name: room.name } })
  return { message: archived ? `Палату прибрано: ${room.name}` : `Палату повернуто: ${room.name}` }
}

export async function reorderRooms(db: Db, user: Actor, ids: string[]) {
  await db.transaction().execute(async (trx) => {
    for (const [i, id] of ids.entries()) await trx.updateTable('rooms').set({ sort: i }).where('id', '=', id as RoomId).execute()
  })
  await audit(db, { userId: user.id, action: 'reorder', object: 'room', objectId: 'all' })
  return { message: 'Порядок палат збережено' }
}

/** Add beds to a room, numbered after the last one; placed on the plan if there is room for them. */
export async function addBeds(db: Db, user: Actor, roomId: string, count: number) {
  const room = await requireRoom(db, roomId)
  if (room.archived_at) throw new AppError(409, 'room_archived', 'Палату прибрано. Спершу поверніть її.')
  const beds = await db.selectFrom('beds').select(['number', 'sort', 'x']).where('room_id', '=', room.id).execute()
  const shape = parse<RoomShape>(room.shape)
  const slots = shape ? bedSlots(shape, beds.length + count, shape.y === 0).slice(beds.length) : []
  const start = Math.max(0, ...beds.map((b) => b.number))
  await db.transaction().execute(async (trx) => {
    for (let i = 0; i < count; i++) {
      const slot = slots[i]
      await trx.insertInto('beds').values({
        id: newId('bed'), room_id: room.id, number: start + i + 1, sort: Math.max(-1, ...beds.map((b) => b.sort)) + 1 + i, in_use: 1,
        x: slot?.x ?? null, y: slot?.y ?? null, rotation: slot?.rotation ?? null, fields: '{}', archived_at: null,
      }).execute()
    }
  })
  await audit(db, { userId: user.id, action: 'add_beds', object: 'room', objectId: room.id, data: { count } })
  return { message: `${room.name}: додано ліжок ${count}` }
}

async function requireBed(db: Db, id: string) {
  const bed = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'beds.archived_at', 'rooms.name as room']).where('beds.id', '=', id as BedId).executeTakeFirst()
  if (!bed) throw notFound('Ліжко')
  return bed
}

/** Close a bed for a while (repair, cleaning) or open it again. A bed with a patient stays open. */
export async function setBedInUse(db: Db, user: Actor, id: string, inUse: boolean, reason: string | null) {
  const bed = await requireBed(db, id)
  if (!inUse && (await openStaysIn(db, [bed.id]))) throw new AppError(409, 'bed_occupied', 'На ліжку лежить пацієнт. Спершу переведіть або випишіть його.')
  await db.updateTable('beds').set({ in_use: inUse ? 1 : 0 }).where('id', '=', bed.id).execute()
  await audit(db, { userId: user.id, action: inUse ? 'open' : 'close', object: 'bed', objectId: bed.id, data: { reason } })
  return { message: `${bed.room}, ліжко ${bed.number}: ${inUse ? 'відкрито' : 'закрито'}` }
}

export async function setBedArchived(db: Db, user: Actor, id: string, archived: boolean) {
  const bed = await requireBed(db, id)
  if (archived && (await openStaysIn(db, [bed.id]))) throw new AppError(409, 'bed_occupied', 'На ліжку лежить пацієнт. Спершу переведіть або випишіть його.')
  await db.updateTable('beds').set({ archived_at: archived ? new Date().toISOString() : null }).where('id', '=', bed.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'bed', objectId: bed.id })
  return { message: `${bed.room}, ліжко ${bed.number}: ${archived ? 'прибрано' : 'повернуто'}` }
}

/* ---------- the plan ---------- */

/**
 * Save the whole layout at once. Hard problems (a bed through a wall, a door longer than its
 * wall, a room off the floor) are refused with the place they are; soft ones (rooms or beds
 * overlapping) are saved and returned as warnings.
 */
export async function saveLayout(db: Db, user: Actor, input: LayoutInput): Promise<{ message: string; warnings: LayoutWarning[] }> {
  const ward = await getWard(db)
  const roomById = new Map(ward.rooms.map((r) => [r.id as string, r]))
  const bedRoom = new Map(ward.rooms.flatMap((r) => r.beds.map((b) => [b.id as string, r] as const)))
  const shapes = new Map(ward.rooms.map((r) => [r.id as string, r.shape]))
  for (const r of input.rooms) { if (!roomById.has(r.id)) throw notFound('Палату'); shapes.set(r.id, r.shape) }
  const places = new Map(ward.rooms.flatMap((r) => r.beds.map((b) => [b.id as string, b.place] as const)))
  for (const b of input.beds) { if (!bedRoom.has(b.id)) throw notFound('Ліжко'); places.set(b.id, b.place) }

  const errors: { field: string; code: string; message: string }[] = []
  const warnings: LayoutWarning[] = []
  const live = ward.rooms.filter((r) => !r.archived)
  for (const room of live) {
    const shape = shapes.get(room.id)
    if (!shape) continue
    if (shape.x + shape.w > input.floorPlan.width || shape.y + shape.h > input.floorPlan.height) errors.push({ field: `rooms.${room.id}`, code: 'outside_floor', message: `${room.name} виходить за межі поверху.` })
    for (const o of shape.openings) if (o.offset + o.width > edgeLength(shape, o.edge)) errors.push({ field: `rooms.${room.id}`, code: 'opening_too_long', message: `${room.name}: ${o.kind === 'door' ? 'двері' : 'вікно'} довші за стіну.` })
    const beds = room.beds.filter((b) => !b.archived)
    for (const b of beds) {
      const place = places.get(b.id)
      if (place && !bedFits(place, shape)) errors.push({ field: `beds.${b.id}`, code: 'outside_room', message: `${room.name}, ліжко ${b.number} виходить за стіни.` })
    }
    for (let i = 0; i < beds.length; i++) for (let j = i + 1; j < beds.length; j++) {
      const a = places.get(beds[i]!.id); const c = places.get(beds[j]!.id)
      if (a && c && overlaps(footprint(a), footprint(c))) warnings.push({ message: `${room.name}: ліжка ${beds[i]!.number} і ${beds[j]!.number} накладаються.` })
    }
  }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = shapes.get(live[i]!.id); const c = shapes.get(live[j]!.id)
    if (a && c && overlaps(a, c)) warnings.push({ message: `${live[i]!.name} і ${live[j]!.name} накладаються.` })
  }
  if (errors.length) throw new ValidationError(errors)

  await db.transaction().execute(async (trx) => {
    await trx.updateTable('wards').set({ floor_plan: JSON.stringify(input.floorPlan) }).where('id', '=', ward.id).execute()
    for (const r of input.rooms) await trx.updateTable('rooms').set({ shape: r.shape ? JSON.stringify(r.shape) : null }).where('id', '=', r.id as RoomId).execute()
    for (const b of input.beds) await trx.updateTable('beds').set({ x: b.place?.x ?? null, y: b.place?.y ?? null, rotation: b.place?.rotation ?? null }).where('id', '=', b.id as BedId).execute()
  })
  await audit(db, { userId: user.id, action: 'layout', object: 'ward', objectId: ward.id, data: { rooms: input.rooms.length, beds: input.beds.length } })
  return { message: 'План збережено', warnings }
}

/** A suggested first layout for the current rooms and beds; not saved until `saveLayout`. */
export async function suggestLayout(db: Db): Promise<LayoutInput> {
  const ward = await getWard(db)
  const live = ward.rooms.filter((r) => !r.archived)
  const auto = autoLayout(live.map((r) => ({ id: r.id, beds: r.beds.filter((b) => !b.archived).map((b) => b.id) })))
  return { floorPlan: auto.floorPlan, rooms: auto.rooms, beds: auto.beds }
}

