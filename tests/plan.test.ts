import { describe, expect, it } from 'vitest'
import type { BedsOf, PlanLayout, RoomShape } from '#shared/types/ward'
import { arrangeRoom, fitRoomToBeds, floorOf, layoutIssues, moveBed, moveRoom, nearestFree, placeBed, placeOpening, placeRoom, resizeRoom, turnBed, turnRoom, wallAt } from '#shared/utils/plan'

/** Three rooms in a row sharing walls (a | b | c) and one across a corridor (d), as the automatic layout makes them. */
const room = (x: number, y: number, w = 400, h = 500): RoomShape => ({ x, y, w, h, openings: [{ kind: 'door', edge: y === 0 ? 's' : 'n', offset: w - 130, width: 90 }] })
const row = (): PlanLayout => ({
  floorPlan: { width: 1200, height: 1240 },
  rooms: { a: room(0, 0), b: room(400, 0), c: room(800, 0), d: room(0, 740) },
  beds: { a1: { x: 70, y: 100, rotation: 0 }, a2: { x: 230, y: 100, rotation: 0 }, b1: { x: 70, y: 100, rotation: 0 } },
})
const bedsOf: BedsOf = { a: ['a1', 'a2'], b: ['b1'], c: [], d: [] }
const valid = (l: PlanLayout) => layoutIssues(Object.entries(l.rooms).map(([id, shape]) => ({ id, name: id, shape, beds: (bedsOf[id] ?? []).map((b, i) => ({ id: b, number: i + 1, place: l.beds[b] ?? null })) })), floorOf(l.rooms)).errors

describe('moving a room', () => {
  it('sticks to a neighbour\'s wall within reach and shows the shared wall', () => {
    const l = row()
    l.rooms['d'] = room(430, 760)
    // Dropped 18 cm short of room a's bottom-right corner lines: it snaps to both.
    const at = moveRoom(l.rooms, 'd', { x: 418, y: 512 }, 30)
    expect(at).toMatchObject({ x: 400, y: 500, blockedBy: [] })
    expect(at.guides).toContainEqual({ axis: 'y', at: 500, from: 400, to: 800, wall: true })
  })

  it('falls back to the 10 cm grid away from any wall', () => {
    expect(moveRoom(row().rooms, 'd', { x: 1334, y: 1287 }, 30)).toMatchObject({ x: 1330, y: 1290 })
  })

  it('never lands on another room: it goes to the nearest free place and says who was in the way', () => {
    const at = moveRoom(row().rooms, 'd', { x: 150, y: 300 }, 30)
    expect(at.blockedBy).toEqual(['a', 'b'])
    expect(at).toMatchObject({ x: 150, y: 500 })
    const far = moveRoom(row().rooms, 'c', { x: 500, y: 40 }, 0)
    expect(far).toMatchObject({ x: 800, y: 40 })
  })

  it('stays on the floor', () => {
    expect(moveRoom(row().rooms, 'd', { x: -80, y: 700 }, 0)).toMatchObject({ x: 0, y: 700 })
  })
})

describe('the nearest free place', () => {
  it('is null when everything inside the bounds is taken', () => {
    expect(nearestFree({ x: 0, y: 0, w: 90, h: 200 }, [{ x: 0, y: 0, w: 300, h: 300 }], { minX: 10, minY: 10, maxX: 200, maxY: 90 })).toBeNull()
  })
})

describe('moving a bed', () => {
  const walls = { w: 400, h: 500 }
  const other = { x: 70, y: 100, rotation: 0 as const }
  it('stays inside the walls', () => {
    expect(moveBed(walls, [], other, { x: 900, y: -50 }, 0)).toMatchObject({ x: 300, y: 10, stop: 'wall' })
  })
  it('does not lie over another bed', () => {
    const at = moveBed(walls, [other], { x: 230, y: 100, rotation: 0 }, { x: 100, y: 110 }, 0)
    expect(at).toMatchObject({ x: 160, y: 110, stop: 'bed' })
  })
  it('lines up with the bed beside it', () => {
    const at = moveBed(walls, [other], { x: 230, y: 100, rotation: 0 }, { x: 236, y: 112 }, 15)
    expect(at).toMatchObject({ x: 230, y: 100, stop: null })
    expect(at?.guides.some((g) => g.axis === 'y' && g.at === 100)).toBe(true)
  })
  it('has nowhere to go in a room that is too small', () => {
    expect(moveBed({ w: 150, h: 150 }, [], other, { x: 20, y: 20 }, 0)).toBeNull()
  })
})

describe('resizing a room', () => {
  it('pushes the rooms in the way when it grows', () => {
    const { layout } = resizeRoom(row(), bedsOf, 'a', 'e', 520)
    expect(layout.rooms['a']).toMatchObject({ x: 0, w: 520 })
    expect(layout.rooms['b']!.x).toBe(520)
    expect(layout.rooms['c']!.x).toBe(920)
    expect(layout.rooms['d']!.x).toBe(0)
    expect(valid(layout)).toEqual([])
  })

  it('brings the rooms beside it along when it shrinks, so the row stays a row', () => {
    const { layout } = resizeRoom(row(), bedsOf, 'b', 'e', 700)
    expect(layout.rooms['b']!.w).toBe(300)
    expect(layout.rooms['c']!.x).toBe(700)
  })

  it('stops at the nearest bed and at the smallest room', () => {
    const beds = resizeRoom(row(), bedsOf, 'a', 'e', 200)
    expect(beds.stop).toBe('beds')
    expect(beds.layout.rooms['a']!.w).toBe(330)
    const small = resizeRoom(row(), bedsOf, 'c', 'e', 810)
    expect(small).toMatchObject({ stop: 'small' })
    expect(small.layout.rooms['c']!.w).toBe(150)
  })

  it('keeps beds and doors where they stand when the left or top wall moves', () => {
    const { layout, stop } = resizeRoom(row(), bedsOf, 'b', 'w', 440)
    expect(stop).toBeNull()
    expect(layout.rooms['b']).toMatchObject({ x: 440, w: 360 })
    expect(layout.beds['b1']).toMatchObject({ x: 30, y: 100 })
    expect(layout.rooms['b']!.openings[0]!.offset).toBe(230)
    // Room a stood against that wall and follows it.
    expect(layout.rooms['a']!.x).toBe(40)
  })

  it('does not push anything off the floor', () => {
    const { layout, stop } = resizeRoom(row(), bedsOf, 'b', 'w', 300)
    expect(stop).toBe('floor')
    expect(layout.rooms['b']).toMatchObject({ x: 400, w: 400 })
    expect(layout.rooms['a']!.x).toBe(0)
  })

  it('keeps a door on a wall that became shorter', () => {
    const { layout } = resizeRoom(row(), bedsOf, 'c', 'e', 960)
    const door = layout.rooms['c']!.openings[0]!
    expect(door.offset + door.width).toBeLessThanOrEqual(160 - 10)
  })
})

describe('beds and their room', () => {
  it('puts a new bed at the end of the row, and grows a full room by one bed', () => {
    const roomy = placeBed({ ...row(), beds: { ...row().beds, b2: null } }, { ...bedsOf, b: ['b1', 'b2'] }, 'b', 'b2')
    expect(roomy.beds['b2']).toEqual({ x: 230, y: 100, rotation: 0 })
    expect(roomy.rooms['b']!.w).toBe(400)
    const of = { ...bedsOf, a: ['a1', 'a2', 'a3'] }
    const full = placeBed({ ...row(), beds: { ...row().beds, a3: null } }, of, 'a', 'a3')
    expect(full.beds['a3']).toEqual({ x: 390, y: 100, rotation: 0 })
    expect(full.rooms['a']!.w).toBe(550)
    expect(full.rooms['b']!.x).toBe(550)
  })

  it('fits a room to its row of beds', () => {
    const wide = row()
    wide.rooms['a']!.w = 400
    const fitted = fitRoomToBeds(wide, bedsOf, 'a')
    // Beds end at 320; the far wall takes the same 70 cm the first bed has.
    expect(fitted.rooms['a']!.w).toBe(390)
    expect(fitted.rooms['b']!.x).toBe(390)
  })

  it('lines beds up along a wall, heads to it, growing the room when the wall is short', () => {
    const of = { ...bedsOf, c: ['c1', 'c2', 'c3', 'c4'] }
    const l = arrangeRoom({ ...row(), beds: { ...row().beds, c1: null, c2: null, c3: null, c4: null } }, of, 'c', 'w')
    expect(l.rooms['c']!.h).toBe(60 + 4 * 90 + 5 * 70)
    expect(Object.values(l.beds).filter((p) => p?.rotation === 270)).toHaveLength(4)
    expect(layoutIssues([{ id: 'c', name: 'c', shape: l.rooms['c']!, beds: of['c']!.map((id, i) => ({ id, number: i + 1, place: l.beds[id]! })) }], floorOf(l.rooms)).errors).toEqual([])
  })

  it('turns a bed about its middle, and moves it off a neighbour', () => {
    const turned = turnBed(row(), bedsOf, 'b', 'b1')
    expect(turned?.beds['b1']).toEqual({ x: 20, y: 160, rotation: 90 })
    const crowded = turnBed(row(), bedsOf, 'a', 'a1')
    expect(crowded && valid(crowded)).toEqual([])
    expect(turnBed(row(), bedsOf, 'b', 'b1', 's')?.beds['b1']?.rotation).toBe(180)
  })

  it('puts a new room beside the last one with its beds inside', () => {
    const l = placeRoom({ ...row(), rooms: { ...row().rooms, e: null }, beds: { ...row().beds, e1: null, e2: null } }, { ...bedsOf, e: ['e1', 'e2'] }, 'e', 'c')
    expect(l.rooms['e']).toMatchObject({ x: 1200, y: 0, w: 390, h: 500 })
    expect(l.beds['e1']).toMatchObject({ y: 100, rotation: 0 })
  })
})

describe('turning a room', () => {
  it('turns its beds, doors and windows with it, about its middle', () => {
    const l = row()
    l.rooms['a']!.openings.push({ kind: 'window', edge: 'n', offset: 140, width: 120 })
    const { layout, moved } = turnRoom(l, bedsOf, 'a', 1)
    expect(layout.rooms['a']).toMatchObject({ w: 500, h: 400 })
    // Bottom wall turns into the left wall, top into the right; distances run the same way round.
    expect(layout.rooms['a']!.openings).toEqual([{ kind: 'door', edge: 'w', offset: 270, width: 90 }, { kind: 'window', edge: 'e', offset: 140, width: 120 }])
    expect(layout.beds['a1']).toEqual({ x: 200, y: 70, rotation: 90 })
    // Room b stood where it turned, so it went to the nearest free place.
    expect(moved).toBe(true)
    expect(valid(layout)).toEqual([])
  })

  it('comes back exactly after four quarter turns', () => {
    const l: PlanLayout = { ...row(), rooms: { a: { ...room(0, 0), x: 1000, y: 1000 } } }
    let next = l
    for (let i = 0; i < 4; i++) next = turnRoom(next, bedsOf, 'a', 1).layout
    expect(next.rooms['a']).toEqual(l.rooms['a'])
    expect(next.beds['a1']).toEqual(l.beds['a1'])
    expect(turnRoom(l, bedsOf, 'a', 1).moved).toBe(false)
    expect(turnRoom(l, bedsOf, 'a', -1).layout).toEqual(turnRoom(l, bedsOf, 'a', 3).layout)
  })
})

describe('doors', () => {
  const shape = row().rooms['a']!
  it('finds the wall nearest to a point', () => {
    expect(wallAt(shape, { x: 380, y: 250 })).toEqual({ edge: 'e', along: 250 })
    expect(wallAt(shape, { x: 120, y: -30 })).toEqual({ edge: 'n', along: 120 })
  })
  it('moves a door to another wall, clear of the corners', () => {
    expect(placeOpening(shape, 0, 'w', 487)).toMatchObject({ edge: 'w', offset: 400 })
    expect(placeOpening(shape, 0, 'n', -40)).toMatchObject({ edge: 'n', offset: 10 })
  })
  it('keeps a door off a window on the same wall', () => {
    const withWindow: RoomShape = { ...shape, openings: [...shape.openings, { kind: 'window', edge: 's', offset: 100, width: 120 }] }
    expect(placeOpening(withWindow, 0, 's', 150)?.offset).toBe(230)
  })
})

describe('checking a layout', () => {
  it('finds nothing wrong with rooms that share walls', () => {
    expect(valid(row())).toEqual([])
  })
  it('warns about a room without a door', () => {
    const l = row()
    l.rooms['c']!.openings = []
    expect(layoutIssues([{ id: 'c', name: 'Палата 3', shape: l.rooms['c']!, beds: [] }], floorOf(l.rooms)).warnings).toEqual([{ message: 'Палата 3 без дверей.' }])
  })
})
