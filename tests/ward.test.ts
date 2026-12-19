import { beforeEach, describe, expect, it } from 'vitest'
import { autoLayout, bedFits } from '#shared/utils/layout'
import type { Db } from '../server/db/client'
import { seedDemo } from '../server/db/seed'
import { SYSTEM } from '../server/services/audit'
import { getBoard } from '../server/services/board'
import { freeBeds } from '../server/services/patients'
import { addBeds, createRoom, getWard, saveLayout, setBedArchived, setBedInUse, setRoomArchived, suggestLayout } from '../server/services/ward'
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

  it('adds a room with numbered beds, adds a bed, and refuses a duplicate name', async () => {
    const { id } = await createRoom(db, SYSTEM, { name: 'Палата 510', kind: 'ward_room', beds: 2 })
    await expect(createRoom(db, SYSTEM, { name: 'Палата 510', kind: 'ward_room', beds: 1 })).rejects.toMatchObject({ code: 'name_taken', field: 'name' })
    await addBeds(db, SYSTEM, id, 1)
    const room = (await getWard(db)).rooms.find((r) => r.id === id)!
    expect(room.beds.map((b) => b.number)).toEqual([1, 2, 3])
    expect((await getBoard(db)).rooms.find((r) => r.id === id)?.beds).toHaveLength(3)
  })

  it('closes and archives only empty beds and rooms; archived ones leave the board and free beds', async () => {
    const ward = await getWard(db)
    const busy = ward.rooms.flatMap((r) => r.beds).find((b) => b.occupied)!
    await expect(setBedInUse(db, SYSTEM, busy.id, false, null)).rejects.toMatchObject({ code: 'bed_occupied' })
    const room = ward.rooms.find((r) => r.beds.some((b) => b.occupied))!
    await expect(setRoomArchived(db, SYSTEM, room.id, true)).rejects.toMatchObject({ code: 'room_in_use' })
    const free = (await freeBeds(db))[0]!
    await setBedInUse(db, SYSTEM, free.id, false, 'ремонт')
    expect((await freeBeds(db)).some((b) => b.id === free.id)).toBe(false)
    await setBedInUse(db, SYSTEM, free.id, true, null)
    await setBedArchived(db, SYSTEM, free.id, true)
    expect((await getBoard(db)).rooms.flatMap((r) => r.beds).some((b) => b.id === free.id)).toBe(false)
    expect((await freeBeds(db)).some((b) => b.id === free.id)).toBe(false)
  })

  it('refuses a bed through a wall and warns about overlaps, saving the rest', async () => {
    const layout = await suggestLayout(db)
    const bed = layout.beds[0]!
    await expect(saveLayout(db, SYSTEM, { ...layout, beds: [{ ...bed, place: { x: 9000, y: 0, rotation: 0 } }] })).rejects.toMatchObject({ errors: [{ code: 'outside_room' }] })
    const [a, b] = layout.beds
    const result = await saveLayout(db, SYSTEM, { ...layout, beds: [a!, { ...b!, place: a!.place }] })
    expect(result.warnings[0]?.message).toMatch(/накладаються/)
  })
})
