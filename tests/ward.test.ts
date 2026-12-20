import { beforeEach, describe, expect, it } from 'vitest'
import { autoLayout, bedFits } from '#shared/utils/layout'
import { layoutIssues } from '#shared/utils/plan'
import type { Db } from '../server/db/client'
import { seedDemo } from '../server/db/seed'
import { SYSTEM } from '../server/services/audit'
import { getBoard } from '../server/services/board'
import { freeBeds } from '../server/services/beds'
import { addBeds, createRoom, getWard, saveLayout, setBedArchived, setBedInUse, setRoomArchived, suggestLayout, updateWard, wardInfo } from '../server/services/ward'
import { freshDb } from './helpers'

describe('auto layout', () => {
  it('puts rooms along both sides of a corridor with every bed inside its room', () => {
    const l = autoLayout([{ id: 'a', beds: ['1', '2', '3'] }, { id: 'b', beds: ['4'] }, { id: 'c', beds: ['5', '6'] }])
    expect(l.rooms.map((r) => r.shape.y)).toEqual([0, 0, 740])
    for (const r of l.rooms) for (const b of l.beds.filter((x) => ({ a: ['1', '2', '3'], b: ['4'], c: ['5', '6'] } as Record<string, string[]>)[r.id]!.includes(x.id))) expect(bedFits(b.place, r.shape)).toBe(true)
  })
})

describe('ward setup', () => {
  let db: Db
  beforeEach(async () => { db = await freshDb(); await seedDemo(db) })

  it('gives the demo ward a plan with every room and bed placed', async () => {
    const ward = await getWard(db)
    expect(ward.floorPlan).not.toBeNull()
    expect(ward.rooms.every((r) => r.shape && r.beds.every((b) => b.place))).toBe(true)
  })

  it('changes the ward\'s names by patch: what is left out stays, hospital null clears it', async () => {
    await updateWard(db, SYSTEM, { name: 'Онкогематологія', hospital: 'Лікарня №1' })
    await updateWard(db, SYSTEM, { name: 'Гематологія' })
    expect(await wardInfo(db)).toEqual({ name: 'Гематологія', hospital: 'Лікарня №1' })
    await updateWard(db, SYSTEM, { hospital: null })
    expect(await wardInfo(db)).toEqual({ name: 'Гематологія', hospital: null })
    await expect(updateWard(db, SYSTEM, { name: ' ' })).rejects.toMatchObject({ errors: [{ field: 'name' }] })
  })

  it('adds a room with numbered beds, adds a bed, and refuses a duplicate name', async () => {
    const { id } = await createRoom(db, SYSTEM, { name: 'Палата 510', kind: 'ward_room', beds: 2 })
    await expect(createRoom(db, SYSTEM, { name: 'Палата 510', kind: 'ward_room', beds: 1 })).rejects.toMatchObject({ code: 'name_taken', field: 'name' })
    const added = await addBeds(db, SYSTEM, id, { count: 1 })
    const room = (await getWard(db)).rooms.find((r) => r.id === id)!
    expect(room.beds.map((b) => b.number)).toEqual([1, 2, 3])
    expect(added.beds).toEqual([{ id: room.beds[2]!.id, number: 3, place: room.beds[2]!.place }])
    expect((await getBoard(db)).rooms.find((r) => r.id === id)?.beds).toHaveLength(3)
  })

  it('closes and archives only empty beds and rooms; archived ones leave the board and free beds', async () => {
    const ward = await getWard(db)
    const busy = ward.rooms.flatMap((r) => r.beds).find((b) => b.occupied)!
    await expect(setBedInUse(db, SYSTEM, busy.id, { inUse: false, reason: null })).rejects.toMatchObject({ code: 'bed_occupied' })
    const room = ward.rooms.find((r) => r.beds.some((b) => b.occupied))!
    await expect(setRoomArchived(db, SYSTEM, room.id, { archived: true })).rejects.toMatchObject({ code: 'room_in_use' })
    const free = (await freeBeds(db))[0]!
    await setBedInUse(db, SYSTEM, free.id, { inUse: false, reason: 'ремонт' })
    expect((await freeBeds(db)).some((b) => b.id === free.id)).toBe(false)
    await setBedInUse(db, SYSTEM, free.id, { inUse: true, reason: null })
    await setBedArchived(db, SYSTEM, free.id, { archived: true })
    expect((await getBoard(db)).rooms.flatMap((r) => r.beds).some((b) => b.id === free.id)).toBe(false)
    expect((await freeBeds(db)).some((b) => b.id === free.id)).toBe(false)
  })

  it('refuses a bed through a wall, beds over each other and rooms over each other', async () => {
    const layout = await suggestLayout(db)
    const bed = layout.beds[0]!
    await expect(saveLayout(db, SYSTEM, { ...layout, beds: [{ ...bed, place: { x: 9000, y: 0, rotation: 0 } }] })).rejects.toMatchObject({ errors: [{ code: 'outside_room' }] })
    const [a, b] = layout.beds
    await expect(saveLayout(db, SYSTEM, { ...layout, beds: [a!, { ...b!, place: a!.place }] })).rejects.toMatchObject({ errors: [{ code: 'beds_overlap', field: `beds.${b!.id}` }] })
    const [first, second] = layout.rooms
    const over = { ...second!, shape: { ...second!.shape, x: first!.shape.x + first!.shape.w / 2 } }
    await expect(saveLayout(db, SYSTEM, { ...layout, rooms: [first!, over, ...layout.rooms.slice(2)] })).rejects.toMatchObject({ errors: expect.arrayContaining([expect.objectContaining({ code: 'rooms_overlap' })]) })
    // Nothing of a refused layout is kept.
    expect((await getWard(db)).rooms.find((r) => r.id === second!.id)?.shape?.x).toBe(second!.shape.x)
  })

  it('saves a moved door that swings the other way, and warns about a bed in a doorway', async () => {
    const layout = await suggestLayout(db)
    const room = layout.rooms[0]!
    const door = { kind: 'door' as const, edge: 'w' as const, offset: 300, width: 90, flip: true }
    expect((await saveLayout(db, SYSTEM, { ...layout, rooms: [{ id: room.id, shape: { ...room.shape, openings: [door] } }] })).warnings).toEqual([])
    expect((await getWard(db)).rooms.find((r) => r.id === room.id)?.shape?.openings).toEqual([door])
    const blocked = { ...door, offset: 150 }
    const result = await saveLayout(db, SYSTEM, { ...layout, rooms: [{ id: room.id, shape: { ...room.shape, openings: [blocked] } }] })
    expect(result.warnings[0]?.message).toMatch(/стоїть у дверях/)
  })

  it('grows a full room for a new bed and moves the rooms beside it, keeping the plan valid', async () => {
    const before = await getWard(db)
    const [first, second] = before.rooms
    expect(second!.shape!.x).toBe(first!.shape!.x + first!.shape!.w)
    await addBeds(db, SYSTEM, first!.id, { count: 1 })
    const after = await getWard(db)
    const grown = after.rooms.find((r) => r.id === first!.id)!
    expect(grown.shape!.w).toBeGreaterThan(first!.shape!.w)
    expect(grown.beds.every((b) => b.place && bedFits(b.place, grown.shape!))).toBe(true)
    // The neighbour still shares the wall, and the floor covers everything.
    expect(after.rooms.find((r) => r.id === second!.id)!.shape!.x).toBe(grown.shape!.x + grown.shape!.w)
    const check = layoutIssues(after.rooms.map((r) => ({ id: r.id, name: r.name, shape: r.shape, beds: r.beds })), after.floorPlan!)
    expect(check.errors).toEqual([])
  })
})
