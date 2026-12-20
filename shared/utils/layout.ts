import { BED_GAP, BED_H, BED_W, GRID, footprint, type BedPlace, type FloorPlan, type RoomShape, type Rotation } from '../types/ward'

/** Sizes of the first layout, in centimetres. */
const ROOM_DEPTH = 500
const CORRIDOR = 240
const snap = (n: number) => Math.round(n / GRID) * GRID

/** How wide a room is drawn for `beds` beds side by side, in centimetres: never under 3 m. */
export function roomWidth(beds: number) { return snap(Math.max(300, BED_GAP + Math.max(1, beds) * (BED_W + BED_GAP))) }

/** Places for `count` beds in a room, heads to the outer wall (north for the top row). */
export function bedSlots(shape: Pick<RoomShape, 'w' | 'h'>, count: number, headNorth: boolean): BedPlace[] {
  return Array.from({ length: count }, (_, i) => ({
    x: snap(BED_GAP + i * (BED_W + BED_GAP)),
    // Leave room for the room's name by the top wall.
    y: headNorth ? 100 : snap(shape.h - 30 - BED_H),
    rotation: (headNorth ? 0 : 180) as Rotation,
  })).filter((p) => p.x + BED_W <= shape.w)
}

/**
 * A first layout for a ward nobody has drawn yet: rooms along both sides of a corridor, each
 * as wide as its beds need, beds side by side with heads to the outer wall, a door onto the
 * corridor and a window on the outer wall. Good enough to start from; the editor refines it.
 */
export function autoLayout(rooms: { id: string; beds: string[] }[]): { floorPlan: FloorPlan; rooms: { id: string; shape: RoomShape }[]; beds: { id: string; place: BedPlace }[] } {
  const half = Math.ceil(rooms.length / 2)
  const rows = [rooms.slice(0, half), rooms.slice(half)]
  const outRooms: { id: string; shape: RoomShape }[] = []
  const outBeds: { id: string; place: BedPlace }[] = []
  let width = 0
  rows.forEach((row, r) => {
    let x = 0
    const top = r === 0
    for (const room of row) {
      const w = roomWidth(room.beds.length)
      const shape: RoomShape = {
        x, y: top ? 0 : ROOM_DEPTH + CORRIDOR, w, h: ROOM_DEPTH,
        openings: [
          { kind: 'door', edge: top ? 's' : 'n', offset: snap(w - 130), width: 90 },
          { kind: 'window', edge: top ? 'n' : 's', offset: snap(w / 2 - 60), width: 120 },
        ],
      }
      outRooms.push({ id: room.id, shape })
      bedSlots(shape, room.beds.length, top).forEach((place, i) => outBeds.push({ id: room.beds[i]!, place }))
      x += w
    }
    width = Math.max(width, x)
  })
  return { floorPlan: { width: Math.max(600, width), height: ROOM_DEPTH * (rows[1]!.length ? 2 : 1) + CORRIDOR }, rooms: outRooms, beds: outBeds }
}

/** Is the bed wholly inside its room? */
export const bedFits = (place: BedPlace, room: Pick<RoomShape, 'w' | 'h'>) => {
  const f = footprint(place)
  return f.x >= 0 && f.y >= 0 && f.x + f.w <= room.w && f.y + f.h <= room.h
}

/** Do two rectangles overlap? Rectangles that only touch (a shared wall) don't. */
export const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Length of a room's wall, for checking where doors and windows go. */
export const edgeLength = (shape: Pick<RoomShape, 'w' | 'h'>, edge: 'n' | 'e' | 's' | 'w') => (edge === 'n' || edge === 's' ? shape.w : shape.h)
