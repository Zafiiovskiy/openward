import { describe, expect, it } from 'vitest'
import type { BedId, RoomId, WardId } from '#shared/ids'
import type { BedPlace, PlanLayout, RoomShape, WardSetup } from '#shared/types/ward'
import { bedIdsByRoom, freeStep, fromLayoutInput, layoutOf, placeNewBeds, roomsForCheck, toLayoutInput } from '#shared/utils/plan'

const shape = (x: number, w = 400): RoomShape => ({ x, y: 0, w, h: 500, openings: [{ kind: 'door', edge: 's', offset: w - 130, width: 90 }] })
const bed = (id: string, number: number, place: BedPlace | null, archived = false) => ({ id: id as BedId, number, inUse: true, archived, occupied: false, place })
/** Two rooms on the plan, one archived room, and an archived bed: what the editor and the server both start from. */
const ward = (): WardSetup => ({
  id: 'w' as WardId, name: 'Відділення', floorPlan: null, hospital: null,
  rooms: [
    { id: 'a' as RoomId, name: 'Палата 1', kind: 'ward', sort: 0, archived: false, shape: shape(0), beds: [bed('a1', 1, { x: 70, y: 100, rotation: 0 }), bed('a2', 2, null), bed('a3', 3, { x: 230, y: 100, rotation: 0 }, true)] },
    { id: 'b' as RoomId, name: 'Палата 2', kind: 'ward', sort: 1, archived: false, shape: shape(400), beds: [bed('b1', 1, { x: 70, y: 100, rotation: 0 })] },
    { id: 'c' as RoomId, name: 'Стара', kind: 'ward', sort: 2, archived: true, shape: shape(800), beds: [] },
  ],
})

describe('the ward as a plan', () => {
  it('leaves archived rooms and beds out, and gives a ward never drawn a floor as big as its rooms', () => {
    const l = layoutOf(ward())
    expect(Object.keys(l.rooms)).toEqual(['a', 'b'])
    expect(l.beds).toEqual({ a1: { x: 70, y: 100, rotation: 0 }, a2: null, b1: { x: 70, y: 100, rotation: 0 } })
    expect(l.floorPlan).toEqual({ width: 800, height: 500 })
    expect(layoutOf({ ...ward(), floorPlan: { width: 2000, height: 900 } }).floorPlan).toEqual({ width: 2000, height: 900 })
    expect(bedIdsByRoom(ward())).toEqual({ a: ['a1', 'a2'], b: ['b1'] })
  })

  it('checks the layout being edited, not the one stored', () => {
    const moved: PlanLayout = { ...layoutOf(ward()), beds: { a1: null, a2: { x: 70, y: 100, rotation: 0 }, b1: null } }
    const [a, b] = roomsForCheck(ward(), moved)
    expect(a!.beds.map((x) => x.place)).toEqual([null, { x: 70, y: 100, rotation: 0 }])
    expect(b!.beds[0]!.place).toBeNull()
  })

  it('goes to the API and back unchanged', () => {
    const l = layoutOf(ward())
    expect(toLayoutInput(l).rooms.map((r) => r.id)).toEqual(['a', 'b'])
    expect(fromLayoutInput(toLayoutInput(l))).toEqual(l)
  })
})

describe('adding beds to a room on the plan', () => {
  it('puts each new bed at the end of the row, apart from the others', () => {
    const l = layoutOf(ward())
    const next = placeNewBeds(l, bedIdsByRoom(ward()), 'b', ['b2', 'b3'])
    const placed = ['b1', 'b2', 'b3'].map((id) => next.beds[id]!)
    expect(placed.every(Boolean)).toBe(true)
    expect(placed[1]!.x).toBeGreaterThan(placed[0]!.x)
    expect(placed[2]!.x).toBeGreaterThan(placed[1]!.x)
    // A room too narrow for three beds grows and moves nothing over its neighbour.
    expect(next.rooms['b']).toMatchObject({ x: 400, w: 550 })
    expect(next.rooms['a']).toEqual(l.rooms['a'])
  })

  it('leaves the plan as it is for a room not on it', () => {
    const l = { ...layoutOf(ward()), rooms: { a: shape(0), b: null } }
    expect(placeNewBeds(l, bedIdsByRoom(ward()), 'b', ['b2'])).toBe(l)
  })
})

describe('a keyboard nudge', () => {
  it('goes as far as the way is free, a grid step at a time', () => {
    expect(freeStep({ x: 0, y: 0 }, 50, 0, (to) => to.x <= 30)).toEqual({ x: 30, y: 0 })
    expect(freeStep({ x: 0, y: 0 }, 50, 0, () => false)).toBeNull()
  })
})
