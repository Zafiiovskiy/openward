import { BED_GAP, BED_H, BED_W, GRID, MIN_ROOM, WALL_GAP, footprint, type BedPlace, type BedsOf, type Edge, type FloorPlan, type LayoutWarning, type Opening, type PlanLayout, type RoomShape, type Rotation, type WardSetup } from '../types/ward'
import type { LayoutInput } from '../schemas/ward'
import { intlLocale, t } from '../i18n'
import { bedLabel } from './beds'
import { edgeLength, overlaps } from './layout'

/**
 * The rules of the floor plan, shared by the editor and the server: rooms never overlap and
 * stick to each other's walls, beds stay inside their room and apart, a room can grow or
 * shrink (carrying its neighbours along), doors and windows stay on a wall. Everything is in
 * centimetres and pure: a function takes a layout and returns the next one.
 */
export interface Rect { x: number; y: number; w: number; h: number }
/** A line drawn while something snaps: at `at` on one axis, between `from` and `to` on the other. `wall` marks a shared wall. */
export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number; wall?: boolean }
interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

const snap = (n: number) => Math.round(n / GRID) * GRID
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

/** The floor is as big as its rooms need, and never tiny. */
export function floorOf(rooms: Record<string, Rect | null>): FloorPlan {
  const placed = Object.values(rooms).filter((r): r is Rect => !!r)
  return { width: Math.max(600, ...placed.map((r) => r.x + r.w)), height: Math.max(300, ...placed.map((r) => r.y + r.h)) }
}

/**
 * The free place nearest to where `target` wants to be: not over any of `others`, inside
 * `bounds` (limits for its top-left corner). Null when there is no such place.
 */
export function nearestFree(target: Rect, others: Rect[], bounds: Bounds): { x: number; y: number } | null {
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) return null
  const tx = clamp(target.x, bounds.minX, bounds.maxX)
  const ty = clamp(target.y, bounds.minY, bounds.maxY)
  // The nearest free point lies on the target's own row or column, or at a corner made by obstacles and bounds.
  const xs = new Set([tx, bounds.minX, bounds.maxX, ...others.flatMap((o) => [o.x - target.w, o.x + o.w])])
  const ys = new Set([ty, bounds.minY, bounds.maxY, ...others.flatMap((o) => [o.y - target.h, o.y + o.h])])
  let best: { x: number; y: number } | null = null
  let bestDistance = Infinity
  for (const x of xs) {
    if (!Number.isFinite(x) || x < bounds.minX || x > bounds.maxX) continue
    for (const y of ys) {
      if (!Number.isFinite(y) || y < bounds.minY || y > bounds.maxY) continue
      const distance = (x - tx) ** 2 + (y - ty) ** 2
      if (distance >= bestDistance) continue
      if (others.some((o) => overlaps({ x, y, w: target.w, h: target.h }, o))) continue
      best = { x, y }
      bestDistance = distance
    }
  }
  return best
}

/** One coordinate: the nearest of `lines` (for either side of the thing) within `reach`, else the grid. */
function stick(lo: number, size: number, lines: number[], reach: number) {
  let best = snap(lo)
  let distance = reach
  for (const line of lines) for (const candidate of [line, line - size]) {
    const d = Math.abs(candidate - lo)
    if (d <= distance && (d < distance || best === snap(lo))) { best = candidate; distance = d }
  }
  return best
}

/**
 * Where a dragged wall of room `id` lands: on the nearest wall of another room, running the same
 * way, within `reach`; else on the grid.
 * @param value the coordinate the pointer put the wall at
 */
export function stickTo(rooms: Record<string, Rect | null>, id: string, edge: Edge, value: number, reach: number): number {
  const lines = Object.entries(rooms).filter(([key, r]) => key !== id && r).flatMap(([, r]) => (edge === 'e' || edge === 'w' ? [r!.x, r!.x + r!.w] : [r!.y, r!.y + r!.h]))
  const near = lines.filter((l) => Math.abs(l - value) <= reach).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0]
  return near ?? snap(value)
}

/**
 * The longest step from `from` towards (dx, dy), shortened a grid step at a time, that lands
 * exactly where asked: a long keyboard nudge goes as far as the way is free.
 * @param lands whether a thing moved to `to` stays there (nothing in the way)
 * @returns where it goes, or null when not even one grid step is free
 */
export function freeStep(from: { x: number; y: number }, dx: number, dy: number, lands: (to: { x: number; y: number }) => boolean) {
  for (let step = Math.max(Math.abs(dx), Math.abs(dy)); step >= GRID; step -= GRID) {
    const to = { x: from.x + Math.sign(dx) * step, y: from.y + Math.sign(dy) * step }
    if (lands(to)) return to
  }
  return null
}

/**
 * Lines to draw for a rectangle that lines up with others: shared walls first, then edges in line.
 * @param walls whether touching edges count as shared walls (rooms) rather than edges in line (beds)
 */
export function guidesFor(rect: Rect, others: Rect[], walls: boolean): Guide[] {
  const guides = new Map<string, Guide>()
  const add = (g: Guide) => {
    const key = `${g.axis}${g.at}${g.wall ? 'w' : ''}`
    const same = guides.get(key)
    guides.set(key, same ? { ...same, from: Math.min(same.from, g.from), to: Math.max(same.to, g.to) } : g)
  }
  for (const o of others) {
    for (const [axis, lo, size, cross, crossSize] of [['x', 'x', 'w', 'y', 'h'], ['y', 'y', 'h', 'x', 'w']] as const) {
      const from = Math.max(rect[cross], o[cross])
      const to = Math.min(rect[cross] + rect[crossSize], o[cross] + o[crossSize])
      const span = { from: Math.min(rect[cross], o[cross]), to: Math.max(rect[cross] + rect[crossSize], o[cross] + o[crossSize]) }
      for (const mine of [rect[lo], rect[lo] + rect[size]]) for (const theirs of [o[lo], o[lo] + o[size]]) {
        if (mine !== theirs) continue
        const touching = walls && to > from && ((mine === rect[lo]) !== (theirs === o[lo]))
        add(touching ? { axis, at: mine, from, to, wall: true } : { axis, at: mine, ...span })
      }
    }
  }
  return [...guides.values()]
}

/**
 * Move a room towards `to`: its walls stick to other rooms' walls within `reach`, otherwise
 * to the grid; if that place is taken it goes to the nearest free one. `blockedBy` names the
 * rooms that were in the way.
 * @param reach how near, in centimetres, a wall must come to another to stick to it (0: grid only)
 */
export function moveRoom(rooms: Record<string, Rect | null>, id: string, to: { x: number; y: number }, reach: number) {
  const me = rooms[id]!
  const others = Object.entries(rooms).filter((e): e is [string, Rect] => e[0] !== id && !!e[1])
  const rects = others.map(([, r]) => r)
  const wanted = {
    x: Math.max(0, stick(to.x, me.w, [0, ...rects.flatMap((r) => [r.x, r.x + r.w])], reach)),
    y: Math.max(0, stick(to.y, me.h, [0, ...rects.flatMap((r) => [r.y, r.y + r.h])], reach)),
    w: me.w, h: me.h,
  }
  const blockedBy = others.filter(([, r]) => overlaps(wanted, r)).map(([k]) => k)
  const free = nearestFree(wanted, rects, { minX: 0, minY: 0, maxX: Infinity, maxY: Infinity }) ?? { x: me.x, y: me.y }
  return { ...free, guides: guidesFor({ ...free, w: me.w, h: me.h }, rects, true), blockedBy }
}

/**
 * Move a bed inside its room (coordinates from the room's corner): it keeps `WALL_GAP` from
 * the walls, lines up with other beds within `reach`, and never lies over another bed.
 * `stop` says what held it back; null as a result means the room has no free place for it.
 * @param reach how near, in centimetres, it must come to another bed's line to stick to it
 */
export function moveBed(room: Pick<RoomShape, 'w' | 'h'>, others: BedPlace[], bed: BedPlace, to: { x: number; y: number }, reach: number) {
  const f = footprint(bed)
  const boxes = others.map(footprint)
  const bounds = { minX: WALL_GAP, minY: WALL_GAP, maxX: room.w - WALL_GAP - f.w, maxY: room.h - WALL_GAP - f.h }
  const sx = stick(to.x, f.w, boxes.flatMap((b) => [b.x, b.x + b.w, b.x + b.w + BED_GAP, b.x - BED_GAP]), reach)
  const sy = stick(to.y, f.h, boxes.flatMap((b) => [b.y, b.y + b.h, b.y + b.h + BED_GAP, b.y - BED_GAP]), reach)
  const wanted = { x: clamp(sx, bounds.minX, Math.max(bounds.minX, bounds.maxX)), y: clamp(sy, bounds.minY, Math.max(bounds.minY, bounds.maxY)), w: f.w, h: f.h }
  const free = nearestFree(wanted, boxes, bounds)
  if (!free) return null
  const stop: 'wall' | 'bed' | null = boxes.some((b) => overlaps(wanted, b)) ? 'bed' : Math.abs(wanted.x - sx) > GRID || Math.abs(wanted.y - sy) > GRID ? 'wall' : null
  return { ...free, guides: guidesFor({ ...free, w: f.w, h: f.h }, boxes, false), stop }
}

/** Keep a door or window on its wall: not longer than the wall, clear of the corners. */
export function fitOpening(shape: Pick<RoomShape, 'w' | 'h'>, o: Opening): Opening {
  const length = edgeLength(shape, o.edge)
  const width = Math.min(o.width, Math.max(40, length - 2 * WALL_GAP))
  return { ...o, width, offset: clamp(o.offset, Math.min(WALL_GAP, length - width), Math.max(0, length - width - WALL_GAP)) }
}

/** The wall nearest to a point inside (or near) a room, and how far along it the point is. */
export function wallAt(shape: Pick<RoomShape, 'w' | 'h'>, p: { x: number; y: number }): { edge: Edge; along: number } {
  const distances: [Edge, number][] = [['n', Math.abs(p.y)], ['s', Math.abs(p.y - shape.h)], ['w', Math.abs(p.x)], ['e', Math.abs(p.x - shape.w)]]
  const edge = distances.reduce((a, b) => (b[1] < a[1] ? b : a))[0]
  return { edge, along: edge === 'n' || edge === 's' ? p.x : p.y }
}

/**
 * Where opening `index` lands when put on `edge` at `offset`: on the grid, clear of corners
 * and of the other openings on that wall. Null when the wall has no room for it.
 */
export function placeOpening(shape: RoomShape, index: number, edge: Edge, offset: number): Opening | null {
  const wanted = fitOpening(shape, { ...shape.openings[index]!, edge, offset: snap(offset) })
  const length = edgeLength(shape, edge)
  const taken = shape.openings.filter((o, i) => i !== index && o.edge === edge).map((o) => ({ x: o.offset - WALL_GAP, y: 0, w: o.width + 2 * WALL_GAP, h: 1 }))
  const free = nearestFree({ x: wanted.offset, y: 0, w: wanted.width, h: 1 }, taken, { minX: Math.min(WALL_GAP, length - wanted.width), maxX: length - wanted.width - WALL_GAP, minY: 0, maxY: 0 })
  return free ? { ...wanted, offset: free.x } : null
}

/** The square a door sweeps as it opens into the room. */
export function doorSwing(shape: Pick<RoomShape, 'w' | 'h'>, o: Opening): Rect {
  if (o.edge === 'n') return { x: o.offset, y: 0, w: o.width, h: o.width }
  if (o.edge === 's') return { x: o.offset, y: shape.h - o.width, w: o.width, h: o.width }
  if (o.edge === 'w') return { x: 0, y: o.offset, w: o.width, h: o.width }
  return { x: shape.w - o.width, y: o.offset, w: o.width, h: o.width }
}

/** What held a wall back: the beds, the smallest room, or the floor's edge; null when nothing did. */
export type ResizeStop = 'beds' | 'small' | 'floor' | null

/**
 * Move one wall of a room to the coordinate `to` (on the floor). Beds stay where they stand,
 * so the wall stops at the nearest bed and at the smallest room. Growing pushes the rooms in
 * the way; shrinking brings along the rooms that stood against that wall, so a row stays a row.
 */
export function resizeRoom(layout: PlanLayout, bedsOf: BedsOf, id: string, edge: Edge, to: number): { layout: PlanLayout; stop: ResizeStop } {
  const before = layout.rooms[id]
  if (!before) return { layout, stop: null }
  const next = clone(layout)
  const room = next.rooms[id]!
  const [lo, size, cross, crossSize] = edge === 'e' || edge === 'w' ? (['x', 'w', 'y', 'h'] as const) : (['y', 'h', 'x', 'w'] as const)
  const far = edge === 'e' || edge === 's'
  const places = (bedsOf[id] ?? []).map((b) => next.beds[b]).filter((p): p is BedPlace => !!p)
  const boxes = places.map(footprint)
  const start = before[lo]
  const end = before[lo] + before[size]
  let stop: ResizeStop = null

  if (far) {
    const forBeds = Math.max(0, ...boxes.map((b) => b[lo] + b[size] + WALL_GAP))
    const least = Math.max(MIN_ROOM, forBeds)
    let want = to - start
    if (want < least) { stop = forBeds >= MIN_ROOM ? 'beds' : 'small'; want = least }
    room[size] = want
  } else {
    const forBeds = boxes.length ? start + Math.min(...boxes.map((b) => b[lo])) - WALL_GAP : Infinity
    const most = Math.min(end - MIN_ROOM, forBeds)
    let want = to
    if (want > most) { stop = forBeds <= end - MIN_ROOM ? 'beds' : 'small'; want = most }
    if (want < 0) { stop = 'floor'; want = 0 }
    const shift = start - want
    room[lo] = want
    room[size] = end - want
    // Beds and the openings on the walls alongside keep their place on the floor.
    for (const p of places) p[lo] += shift
    for (const o of room.openings) if ((o.edge === 'n' || o.edge === 's') === (lo === 'x')) o.offset += shift
  }
  room.openings = room.openings.map((o) => fitOpening(room, o))

  const delta = far ? room[size] - before[size] : room[lo] - before[lo]
  const ids = Object.keys(next.rooms).filter((k) => k !== id && next.rooms[k])
  if (delta !== 0 && far === (delta > 0)) {
    // Growing: whatever is now in the way moves on, and pushes what is in its way.
    const pushers = [id]
    for (let guard = 0; guard < 500; guard++) {
      let moved = false
      for (const k of ids) for (const p of pushers) {
        const o = next.rooms[k]!
        const r = next.rooms[p]!
        if (k === p || !overlaps(o, r)) continue
        o[lo] = far ? r[lo] + r[size] : r[lo] - o[size]
        if (!pushers.includes(k)) pushers.push(k)
        moved = true
      }
      if (!moved) break
    }
    const least = Math.min(...ids.map((k) => next.rooms[k]![lo]), 0)
    // Nothing is pushed off the floor's top-left corner: grow only as far as there is room.
    if (least < 0) return { layout: resizeRoom(layout, bedsOf, id, edge, room[lo] - least).layout, stop: 'floor' }
  } else if (delta !== 0) {
    // Shrinking: the rooms that stood against this wall (and those against them) follow it.
    const facing = (r: Rect) => (far ? r[lo] + r[size] : r[lo])
    const back = (r: Rect) => (far ? r[lo] : r[lo] + r[size])
    const beside = (a: Rect, b: Rect) => a[cross] < b[cross] + b[crossSize] && b[cross] < a[cross] + a[crossSize]
    const chain: string[] = []
    const front: Rect[] = [before]
    for (let grew = true; grew;) {
      grew = false
      for (const k of ids) {
        const o = layout.rooms[k]!
        if (chain.includes(k) || !front.some((f) => back(o) === facing(f) && beside(o, f))) continue
        chain.push(k)
        front.push(o)
        grew = true
      }
    }
    const moved = chain.map((k) => { const m: Rect = { ...layout.rooms[k]! }; m[lo] += delta; return m })
    const still = [room, ...ids.filter((k) => !chain.includes(k)).map((k) => next.rooms[k]!)]
    if (moved.every((m) => m[lo] >= 0 && !still.some((s) => overlaps(m, s)))) chain.forEach((k) => { next.rooms[k]![lo] += delta })
  }
  return { layout: next, stop }
}

/**
 * The places of a room's beds that are on the plan.
 * @param except a bed to leave out, usually the one being moved
 */
export const placesIn = (layout: PlanLayout, bedsOf: BedsOf, roomId: string, except?: string) =>
  (bedsOf[roomId] ?? []).filter((b) => b !== except).map((b) => layout.beds[b]).filter((p): p is BedPlace => !!p)

/** Grow a room (never shrink it) until all its beds are inside, pushing neighbours along. */
export function growToFit(layout: PlanLayout, bedsOf: BedsOf, id: string): PlanLayout {
  let next = clone(layout)
  for (const b of bedsOf[id] ?? []) {
    const p = next.beds[b]
    if (p) { p.x = Math.max(WALL_GAP, p.x); p.y = Math.max(WALL_GAP, p.y) }
  }
  for (const [edge, lo, size] of [['e', 'x', 'w'], ['s', 'y', 'h']] as const) {
    const room = next.rooms[id]
    if (!room) return layout
    const need = Math.max(0, ...placesIn(next, bedsOf, id).map(footprint).map((f) => f[lo] + f[size] + WALL_GAP))
    if (need > room[size]) next = resizeRoom(next, bedsOf, id, edge, room[lo] + need).layout
  }
  return next
}

/**
 * Fit a room to its beds: along the row of beds the far wall comes as close as the near one
 * is (never closer than the wall gap, never further than the usual gap); across the row the
 * room only grows if a bed sticks out. Neighbours follow.
 */
export function fitRoomToBeds(layout: PlanLayout, bedsOf: BedsOf, id: string): PlanLayout {
  const grown = growToFit(layout, bedsOf, id)
  const room = grown.rooms[id]
  const places = placesIn(grown, bedsOf, id)
  const boxes = places.map(footprint)
  if (!room || !places.length) return grown
  // Beds with heads to the top or bottom wall stand in a row from left to right.
  const [edge, lo, size] = places[0]!.rotation % 180 === 0 ? (['e', 'x', 'w'] as const) : (['s', 'y', 'h'] as const)
  const near = Math.min(...boxes.map((b) => b[lo]))
  const farSide = Math.max(...boxes.map((b) => b[lo] + b[size]))
  return resizeRoom(grown, bedsOf, id, edge, room[lo] + farSide + clamp(near, WALL_GAP, BED_GAP)).layout
}

/** Which wall the beds' heads go to by default: the one opposite the door. */
function headWall(shape: RoomShape): Edge {
  const door = shape.openings.find((o) => o.kind === 'door')?.edge ?? 's'
  return ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[door]
}
const HEAD_ROTATION: Record<Edge, Rotation> = { n: 0, e: 90, s: 180, w: 270 }
/** The wall a bed's head points to. */
export const headOf = (rotation: Rotation): Edge => (['n', 'e', 's', 'w'] as const)[rotation / 90]!

// The room's name is written in the top-left corner: beds by the left wall start below it,
// and beds by the top wall stand a little lower.
const leadOf = (wall: Edge) => (wall === 'w' ? 60 : 0)
/** How long the wall (`tight` at the least, `roomy` with the usual gaps) and how deep the room must be for a row of beds. */
export function rowNeeds(count: number, wall: Edge) {
  return {
    tight: leadOf(wall) + count * BED_W + (count + 1) * 30,
    roomy: leadOf(wall) + count * BED_W + (count + 1) * BED_GAP,
    across: BED_H + (wall === 'n' ? 100 : 30) + WALL_GAP,
  }
}

/** Places for `count` beds along a wall, heads to it, evenly spaced. The room must be big enough (`rowNeeds`). */
export function arrangeBeds(shape: Pick<RoomShape, 'w' | 'h'>, count: number, wall: Edge): BedPlace[] {
  const horizontal = wall === 'n' || wall === 's'
  const lead = leadOf(wall)
  const length = (horizontal ? shape.w : shape.h) - lead
  const depth = horizontal ? shape.h : shape.w
  const gap = clamp(Math.floor((length - count * BED_W) / (count + 1) / GRID) * GRID, WALL_GAP, 150)
  return Array.from({ length: count }, (_, i) => {
    const pos = lead + gap + i * (BED_W + gap)
    if (wall === 'n') return { x: pos, y: 100, rotation: 0 as Rotation }
    if (wall === 's') return { x: pos, y: snap(depth - 30 - BED_H), rotation: 180 as Rotation }
    if (wall === 'w') return { x: 30, y: pos, rotation: 270 as Rotation }
    return { x: snap(depth - 30 - BED_H), y: pos, rotation: 90 as Rotation }
  })
}

/** Line all of a room's beds up along a wall, growing the room if they need more of it. */
export function arrangeRoom(layout: PlanLayout, bedsOf: BedsOf, id: string, wall?: Edge): PlanLayout {
  const shape = layout.rooms[id]
  const beds = bedsOf[id] ?? []
  if (!shape || !beds.length) return layout
  const to = wall ?? headWall(shape)
  const horizontal = to === 'n' || to === 's'
  const { tight, roomy, across } = rowNeeds(beds.length, to)
  let next = clone(layout)
  // Beds leave the plan while the walls move, so nothing holds a wall back.
  for (const b of beds) next.beds[b] = null
  if (tight > (horizontal ? shape.w : shape.h)) next = resizeRoom(next, bedsOf, id, horizontal ? 'e' : 's', (horizontal ? shape.x : shape.y) + roomy).layout
  if (across > (horizontal ? shape.h : shape.w)) next = resizeRoom(next, bedsOf, id, horizontal ? 's' : 'e', (horizontal ? shape.y : shape.x) + across).layout
  arrangeBeds(next.rooms[id]!, beds.length, to).forEach((place, i) => { next.beds[beds[i]!] = place })
  return next
}

/**
 * Put a bed that is not on the plan into its room: at the end of the row of beds, or in a
 * gap in that row; when the row is full the room grows by one bed.
 */
export function placeBed(layout: PlanLayout, bedsOf: BedsOf, roomId: string, bedId: string): PlanLayout {
  const shape = layout.rooms[roomId]
  if (!shape) return layout
  const others = placesIn(layout, bedsOf, roomId, bedId)
  if (!others.length) return arrangeRoom({ ...layout, beds: { ...layout.beds, [bedId]: null } }, { ...bedsOf, [roomId]: [bedId] }, roomId)
  const last = others[others.length - 1]!
  const [row, size] = last.rotation % 180 === 0 ? (['x', 'w'] as const) : (['y', 'h'] as const)
  const boxes = others.map(footprint)
  const f = footprint(last)
  const next = clone(layout)
  const fits = (p: { x: number; y: number }, air: number) =>
    p.x >= WALL_GAP && p.y >= WALL_GAP && p.x + f.w + WALL_GAP <= shape.w && p.y + f.h + WALL_GAP <= shape.h
    && !boxes.some((b) => overlaps({ ...p, w: f.w, h: f.h }, { x: b.x - air, y: b.y - air, w: b.w + 2 * air, h: b.h + 2 * air }))
  // At the end of the row with the usual gap, else in a free place along the row.
  const after = { x: last.x, y: last.y, [row]: Math.max(...boxes.map((b) => b[row] + b[size])) + BED_GAP } as { x: number; y: number }
  const spots = [after]
  for (let t = WALL_GAP; t <= shape[size]; t += GRID) spots.push({ x: last.x, y: last.y, [row]: t } as { x: number; y: number })
  const spot = spots.find((p, i) => fits(p, i === 0 ? 0 : 30))
  if (spot) { next.beds[bedId] = { ...spot, rotation: last.rotation }; return next }
  // The room is full: it grows by one bed, keeping the margin the first bed has.
  next.beds[bedId] = { ...after, rotation: last.rotation }
  const margin = clamp(Math.min(...boxes.map((b) => b[row])), WALL_GAP, BED_GAP)
  return resizeRoom(next, bedsOf, roomId, row === 'x' ? 'e' : 's', shape[row] + after[row] + f[size] + margin).layout
}

/**
 * Turn a bed so its head points to `head` (by default a quarter turn clockwise), about its
 * middle. If it no longer fits, it moves to the nearest free place; if the room is too small
 * for it that way, the room grows. Null when other beds leave it no place.
 */
export function turnBed(layout: PlanLayout, bedsOf: BedsOf, roomId: string, bedId: string, head?: Edge): PlanLayout | null {
  const bed = layout.beds[bedId]
  if (!bed || !layout.rooms[roomId]) return null
  const rotation = head ? HEAD_ROTATION[head] : (((bed.rotation + 90) % 360) as Rotation)
  const was = footprint(bed)
  const now = footprint({ ...bed, rotation })
  const turned: BedPlace = { x: snap(was.x + was.w / 2 - now.w / 2), y: snap(was.y + was.h / 2 - now.h / 2), rotation }
  let next = clone(layout)
  const settle = (l: PlanLayout) => moveBed(l.rooms[roomId]!, placesIn(l, bedsOf, roomId, bedId), turned, turned, 0)
  let place = settle(next)
  if (!place) {
    next.beds[bedId] = { ...turned, x: Math.max(WALL_GAP, turned.x), y: Math.max(WALL_GAP, turned.y) }
    next = growToFit(next, bedsOf, roomId)
    place = settle(next)
    if (!place) return null
  }
  next.beds[bedId] = { x: place.x, y: place.y, rotation }
  return next
}

/** Quarter turns clockwise for each wall, so a wall's opening keeps its side of the room as it turns. */
const NEXT_WALL: Record<Edge, Edge> = { n: 'e', e: 's', s: 'w', w: 'n' }

/** A room's shape and beds turned a quarter clockwise about its middle, in the room's own coordinates. */
function quarterTurn(shape: RoomShape, places: Record<string, BedPlace>) {
  const { w, h } = shape
  const turned: RoomShape = {
    ...shape,
    x: snap(shape.x + w / 2 - h / 2), y: snap(shape.y + h / 2 - w / 2), w: h, h: w,
    // Walls that run the other way after the turn count their openings from the other end.
    openings: shape.openings.map((o) => ({ ...o, edge: NEXT_WALL[o.edge], offset: o.edge === 'e' || o.edge === 'w' ? h - o.offset - o.width : o.offset })),
  }
  const beds = Object.fromEntries(Object.entries(places).map(([id, p]) => {
    const f = footprint(p)
    return [id, { x: h - f.y - f.h, y: f.x, rotation: ((p.rotation + 90) % 360) as Rotation }]
  }))
  return { shape: turned, beds }
}

/**
 * Turn a room by `quarters` quarter turns clockwise (negative: anticlockwise) about its middle,
 * with its beds, doors and windows. If other rooms are in the way it goes to the nearest free
 * place; `moved` says so. The room never leaves the floor's top-left corner.
 */
export function turnRoom(layout: PlanLayout, bedsOf: BedsOf, id: string, quarters: number): { layout: PlanLayout; moved: boolean } {
  const start = layout.rooms[id]
  const turns = ((quarters % 4) + 4) % 4
  if (!start || !turns) return { layout, moved: false }
  let shape: RoomShape = clone(start)
  let beds = Object.fromEntries((bedsOf[id] ?? []).map((b) => [b, layout.beds[b]]).filter((e): e is [string, BedPlace] => !!e[1]))
  for (let i = 0; i < turns; i++) ({ shape, beds } = quarterTurn(shape, beds))
  const wanted = { x: Math.max(0, shape.x), y: Math.max(0, shape.y), w: shape.w, h: shape.h }
  const others = Object.entries(layout.rooms).filter((e): e is [string, RoomShape] => e[0] !== id && !!e[1]).map(([, r]) => r)
  const free = nearestFree(wanted, others, { minX: 0, minY: 0, maxX: Infinity, maxY: Infinity }) ?? wanted
  const next = clone(layout)
  next.rooms[id] = { ...shape, x: free.x, y: free.y }
  Object.assign(next.beds, beds)
  // Kept on the floor by its top or left edge is not "moved": only other rooms in the way are.
  return { layout: next, moved: free.x !== wanted.x || free.y !== wanted.y }
}

/**
 * Put a room that is not on the plan next to `beside` (same depth, door on the same side),
 * or at the floor's corner when it is the first, with its beds lined up inside.
 */
export function placeRoom(layout: PlanLayout, bedsOf: BedsOf, id: string, beside?: string): PlanLayout {
  const model = beside ? layout.rooms[beside] : null
  const count = (bedsOf[id] ?? []).length
  const door = model?.openings.find((o) => o.kind === 'door')?.edge ?? 's'
  const w = snap(Math.max(300, BED_GAP + Math.max(1, count) * (BED_W + BED_GAP)))
  const h = model?.h ?? 500
  const shape: RoomShape = { x: 0, y: 0, w, h, openings: [fitOpening({ w, h }, { kind: 'door', edge: door, offset: door === 'n' || door === 's' ? w - 130 : h - 130, width: 90 })] }
  const rects: Record<string, Rect | null> = { ...layout.rooms, [id]: shape }
  const at = moveRoom(rects, id, model ? { x: model.x + model.w, y: model.y } : { x: 0, y: 0 }, 0)
  const next = clone(layout)
  next.rooms[id] = { ...shape, x: at.x, y: at.y }
  return arrangeRoom(next, bedsOf, id)
}

/**
 * Put new beds, one after another, at the end of their room's row (`placeBed`); a full room grows.
 * @param ids the new beds, not yet in `bedsOf`
 * @returns the layout with their places, or the same layout when the room isn't on the plan
 */
export function placeNewBeds(layout: PlanLayout, bedsOf: BedsOf, roomId: string, ids: string[]): PlanLayout {
  if (!layout.rooms[roomId]) return layout
  const of = { ...bedsOf }
  let next = layout
  for (const id of ids) {
    of[roomId] = [...(of[roomId] ?? []), id]
    next = placeBed({ ...next, beds: { ...next.beds, [id]: null } }, of, roomId, id)
  }
  return next
}

/** The ward's rooms and beds the plan works with: archived ones are left out. */
type WardPlan = Pick<WardSetup, 'floorPlan' | 'rooms'>
const liveRooms = (ward: Pick<WardSetup, 'rooms'>) => ward.rooms.filter((r) => !r.archived)

/** Each room's beds (ids, in order), archived ones left out. */
export function bedIdsByRoom(ward: Pick<WardSetup, 'rooms'>): BedsOf {
  return Object.fromEntries(liveRooms(ward).map((r) => [r.id, r.beds.filter((b) => !b.archived).map((b) => b.id as string)]))
}

/** The ward's plan as stored: every room's shape and bed's place; a ward never drawn gets a floor as big as its rooms. */
export function layoutOf(ward: WardPlan): PlanLayout {
  const live = liveRooms(ward)
  const shapes = Object.fromEntries(live.map((r) => [r.id, r.shape]))
  return {
    floorPlan: ward.floorPlan ?? floorOf(shapes),
    rooms: shapes,
    beds: Object.fromEntries(live.flatMap((r) => r.beds.filter((b) => !b.archived).map((b) => [b.id, b.place]))),
  }
}

/** The ward's rooms with their shapes and beds' places taken from `layout`, as `layoutIssues` checks them. */
export function roomsForCheck(ward: Pick<WardSetup, 'rooms'>, layout: Pick<PlanLayout, 'rooms' | 'beds'>): RoomForCheck[] {
  return liveRooms(ward).map((r) => ({
    id: r.id, name: r.name, shape: layout.rooms[r.id] ?? null,
    beds: r.beds.filter((b) => !b.archived).map((b) => ({ id: b.id, number: b.number, place: layout.beds[b.id] ?? null })),
  }))
}

/** A layout as the API sends and takes it: lists of rooms and beds rather than maps. */
export function toLayoutInput(layout: PlanLayout): LayoutInput {
  return {
    floorPlan: layout.floorPlan,
    rooms: Object.entries(layout.rooms).map(([id, shape]) => ({ id, shape })),
    beds: Object.entries(layout.beds).map(([id, place]) => ({ id, place })),
  }
}

/** The API's layout (`toLayoutInput`) as the editor and the plan rules use it. */
export function fromLayoutInput(input: LayoutInput): PlanLayout {
  return {
    floorPlan: input.floorPlan,
    rooms: Object.fromEntries(input.rooms.map((r) => [r.id, r.shape])),
    beds: Object.fromEntries(input.beds.map((b) => [b.id, b.place])),
  }
}

/** Centimetres as metres in the reader's way of writing numbers: "3,5" or "3.5". */
const toMetres = (cm: number) => (cm / 100).toLocaleString(intlLocale())
/** A length in metres, in words: "3,5 м". */
export const metres = (cm: number) => t('plan.units.metres', { value: toMetres(cm) })
/** A size in metres, in words: "3,5 × 5 м". */
export const sizeText = (w: number, h: number) => t('plan.units.size', { width: toMetres(w), height: toMetres(h) })

/** A rule a layout breaks: `field` is `rooms.<id>` or `beds.<id>`, `code` stable, `message` in words. */
export interface LayoutIssue { field: string; code: string; message: string }
/** A room as `layoutIssues` checks it: its shape and its beds' places (null: not on the plan). */
export interface RoomForCheck { id: string; name: string; shape: RoomShape | null; beds: { id: string; number: number; place: BedPlace | null }[] }

/**
 * Everything wrong with a layout. Errors make it impossible (a room off the floor or over
 * another, a bed through a wall or over another bed, a door longer than its wall) and are
 * refused; warnings are things to look at (a bed in a doorway, a room without a door).
 */
export function layoutIssues(rooms: RoomForCheck[], floor: FloorPlan): { errors: LayoutIssue[]; warnings: LayoutWarning[] } {
  const errors: LayoutIssue[] = []
  const warnings: LayoutWarning[] = []
  const placed = rooms.filter((r): r is RoomForCheck & { shape: RoomShape } => !!r.shape)
  for (const room of placed) {
    const { shape } = room
    if (shape.x + shape.w > floor.width || shape.y + shape.h > floor.height) errors.push({ field: `rooms.${room.id}`, code: 'outside_floor', message: t('plan.rules.outsideFloor', { room: room.name }) })
    for (const o of shape.openings) if (o.offset + o.width > edgeLength(shape, o.edge)) errors.push({ field: `rooms.${room.id}`, code: 'opening_too_long', message: t(o.kind === 'door' ? 'plan.rules.doorTooLong' : 'plan.rules.windowTooLong', { room: room.name }) })
    const beds = room.beds.filter((b): b is typeof b & { place: BedPlace } => !!b.place)
    for (const b of beds) {
      const f = footprint(b.place)
      if (f.x < 0 || f.y < 0 || f.x + f.w > shape.w || f.y + f.h > shape.h) errors.push({ field: `beds.${b.id}`, code: 'outside_room', message: t('plan.rules.bedOutsideRoom', { bed: bedLabel(room.name, b.number) }) })
    }
    for (let i = 0; i < beds.length; i++) for (let j = i + 1; j < beds.length; j++) {
      if (overlaps(footprint(beds[i]!.place), footprint(beds[j]!.place))) errors.push({ field: `beds.${beds[j]!.id}`, code: 'beds_overlap', message: t('plan.rules.bedsOverlap', { room: room.name, a: beds[i]!.number, b: beds[j]!.number }) })
    }
    const doors = shape.openings.filter((o) => o.kind === 'door')
    if (!doors.length) warnings.push({ message: t('plan.rules.noDoor', { room: room.name }) })
    for (const d of doors) {
      const inWay = beds.filter((b) => overlaps(footprint(b.place), doorSwing(shape, d)))
      if (inWay.length) warnings.push({ message: t('plan.rules.bedInDoorway', { room: room.name, beds: inWay.map((b) => b.number).join(', '), count: inWay.length }) })
    }
  }
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    if (overlaps(placed[i]!.shape, placed[j]!.shape)) errors.push({ field: `rooms.${placed[j]!.id}`, code: 'rooms_overlap', message: t('plan.rules.roomsOverlap', { a: placed[i]!.name, b: placed[j]!.name }) })
  }
  return { errors, warnings }
}
