<script setup lang="ts">
import type { BedState } from '#shared/types/board'
import { BED_H, BED_W, footprint, type BedPlace, type Edge, type FloorPlan, type Opening, type RoomShape } from '#shared/types/ward'
import { doorSwing } from '#shared/utils/plan'

/**
 * The floor plan drawn in SVG, in centimetres: walls with door and window openings, rooms'
 * names, and beds with the same symbol as the rooms view. Used by the bed board (to act on a
 * bed) and by the plan editor (to move rooms, beds and doors); it draws, the caller decides
 * what a press means and draws its own handles and guides in the `under` and `over` slots.
 */
export interface PlanBed { id: string; number: number; state: BedState; place: BedPlace | null; label?: string; note?: string; noteClass?: string; aria: string; disabled?: boolean }
export interface PlanRoom { id: string; name: string; caption?: string; shape: RoomShape | null; beds: PlanBed[] }
export type PlanPart = 'room' | 'bed' | 'opening' | 'floor'
/** Between the screen and the floor: what the editor needs to place things under the pointer. Null before the plan is drawn. */
export interface PlanSpace {
  /** A point on the screen (client pixels) in the floor's centimetres. */
  toFloor: (clientX: number, clientY: number) => DOMPoint | null
  /** A point of the floor (centimetres) on the screen. */
  toScreen: (x: number, y: number) => DOMPoint | null
}

const { floor, rooms, selectedId = null, liftedId = null, spin = null, scale, editable = false, pad = 40 } = defineProps<{
  floor: FloorPlan
  rooms: PlanRoom[]
  selectedId?: string | null
  /** The room or bed being dragged in the editor: drawn as picked up. */
  liftedId?: string | null
  /** The room or bed being turned in the editor, drawn turned by `angle` degrees about (x, y). */
  spin?: { id: string; angle: number; x: number; y: number } | null
  /** Pixels per centimetre. */
  scale: number
  editable?: boolean
  /** Empty margin around the floor, in centimetres. */
  pad?: number
}>()
const emit = defineEmits<{
  press: [part: PlanPart, id: string, event: PointerEvent, index?: number]
  activate: [part: PlanPart, id: string, index?: number]
}>()
const svg = ref<SVGSVGElement>()
const toFloor = (clientX: number, clientY: number) => {
  const m = svg.value?.getScreenCTM()
  return m ? new DOMPoint(clientX, clientY).matrixTransform(m.inverse()) : null
}
const toScreen = (x: number, y: number) => {
  const m = svg.value?.getScreenCTM()
  return m ? new DOMPoint(x, y).matrixTransform(m) : null
}
defineExpose<PlanSpace>({ toFloor, toScreen })

const WALL = 10
const placed = computed(() => rooms.filter((r) => r.shape))
const turned = (id: string) => (spin && spin.id === id ? `rotate(${spin.angle} ${spin.x} ${spin.y})` : undefined)
/** In the editor a room's name stays readable however far the plan is zoomed out. */
const nameSize = computed(() => (editable ? Math.max(30, Math.min(64, 11 / scale)) : 30))

interface Box { x: number; y: number; w: number; h: number }
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
/** What a room's name must not cover, relative to the room: each bed with the words under (or over) it, and each door's swing. */
function obstacles(room: PlanRoom): Box[] {
  const shape = room.shape!
  const beds = room.beds.filter((b) => b.place).map((b) => {
    const f = footprint(b.place!)
    return b.place!.rotation === 180 ? { x: f.x, y: f.y - 85, w: f.w, h: f.h + 85 } : { x: f.x, y: f.y, w: f.w, h: f.h + 70 }
  })
  const doors = shape.openings.filter((o) => o.kind === 'door').map((o) => doorSwing(shape, o))
  return [...beds, ...doors]
}
/**
 * Where a room's name and caption go: the first corner (top left, bottom left, top right,
 * bottom right) whose words cover no bed and no door's swing, at the largest size that fits
 * the room's width and finds such a corner; failing that, the corner covering least.
 */
const names = computed(() => new Map(placed.value.map((room) => {
  const shape = room.shape!
  const blocks = obstacles(room)
  const fits = Math.max(14, Math.min(nameSize.value, (shape.w - 48) / (Math.max(room.name.length, 1) * 0.6)))
  const at = (size: number) => {
    const width = Math.max(room.name.length * size * 0.6, (room.caption?.length ?? 0) * 24 * 0.56) + 16
    const height = 16 + size + (room.caption ? 34 : 0) + 14
    const left = 24 - 8; const right = shape.w - 24 - width + 8; const bottom = shape.h - height
    const corners = [{ x: left, y: 0, end: false }, { x: left, y: bottom, end: false }, { x: right, y: 0, end: true }, { x: right, y: bottom, end: true }]
    return corners.map((c) => ({ ...c, size, cover: blocks.reduce((sum, b) => sum + overlap({ x: c.x, y: c.y, w: width, h: height }, b), 0) }))
  }
  let best: ReturnType<typeof at>[number] | undefined
  for (let size = fits; !best && size >= Math.min(fits, 20); size *= 0.85) best = at(size).find((c) => c.cover === 0)
  best ??= at(fits).reduce((a, b) => (b.cover < a.cover ? b : a))
  return [room.id, {
    size: best.size, anchor: best.end ? 'end' : 'start',
    x: shape.x + (best.end ? shape.w - 24 : 24), y: shape.y + best.y + 16 + best.size, captionY: shape.y + best.y + 16 + best.size + 34,
  }] as const
})))

/** Wall pieces between openings, and the openings themselves, for one edge of a room. */
function edgePath(shape: RoomShape, edge: Edge) {
  const horizontal = edge === 'n' || edge === 's'
  const len = horizontal ? shape.w : shape.h
  const doors = shape.openings.filter((o) => o.edge === edge && o.kind === 'door').sort((a, b) => a.offset - b.offset)
  const pieces: [number, number][] = []
  let at = 0
  for (const d of doors) { if (d.offset > at) pieces.push([at, d.offset]); at = Math.max(at, d.offset + d.width) }
  if (at < len) pieces.push([at, len])
  const point = (t: number) => (edge === 'n' ? [shape.x + t, shape.y] : edge === 's' ? [shape.x + t, shape.y + shape.h] : edge === 'w' ? [shape.x, shape.y + t] : [shape.x + shape.w, shape.y + t])
  return pieces.map(([a, b]) => { const [x1, y1] = point(a); const [x2, y2] = point(b); return `M${x1} ${y1} L${x2} ${y2}` }).join(' ')
}
const EDGES: Edge[] = ['n', 'e', 's', 'w']

/** A door's leaf and swing, opening into the room; `flip` hangs it on the other side of the opening. */
function doorPath(shape: RoomShape, o: Opening) {
  const r = o.width
  // Along the wall: where the hinge is and which way the opening runs from it; into the room: which way the leaf swings.
  const horizontal = o.edge === 'n' || o.edge === 's'
  const fromStart = (o.edge === 'n' || o.edge === 'e') !== Boolean(o.flip)
  const along = fromStart ? 1 : -1
  const inward = o.edge === 'n' || o.edge === 'w' ? 1 : -1
  const hinge = o.offset + (fromStart ? 0 : o.width)
  const hx = horizontal ? shape.x + hinge : o.edge === 'w' ? shape.x : shape.x + shape.w
  const hy = horizontal ? (o.edge === 'n' ? shape.y : shape.y + shape.h) : shape.y + hinge
  const [lx, ly] = horizontal ? [hx, hy + inward * r] : [hx + inward * r, hy]
  const [ex, ey] = horizontal ? [hx + along * r, hy] : [hx, hy + along * r]
  // The arc bulges away from the hinge: its sweep depends on which way round leaf and opening lie.
  const sweep = (horizontal ? along * inward : -along * inward) > 0 ? 0 : 1
  return `M${hx} ${hy} L${lx} ${ly} A${r} ${r} 0 0 ${sweep} ${ex} ${ey}`
}
function windowRect(shape: RoomShape, o: Opening) {
  if (o.edge === 'n' || o.edge === 's') return { x: shape.x + o.offset, y: (o.edge === 'n' ? shape.y : shape.y + shape.h) - WALL / 2, width: o.width, height: WALL }
  return { x: (o.edge === 'w' ? shape.x : shape.x + shape.w) - WALL / 2, y: shape.y + o.offset, width: WALL, height: o.width }
}
/** What a press on a door or window may hit: a door's swing with its piece of wall, a window with some air around it. */
function openingHit(shape: RoomShape, o: Opening) {
  const air = Math.max(WALL, 12 / scale)
  if (o.kind === 'window') { const r = windowRect(shape, o); return { x: r.x - (r.width === WALL ? air : 0), y: r.y - (r.height === WALL ? air : 0), width: r.width + (r.width === WALL ? 2 * air : 0), height: r.height + (r.height === WALL ? 2 * air : 0) } }
  const s = doorSwing(shape, o)
  const out = { n: [0, -air], s: [0, air], w: [-air, 0], e: [air, 0] }[o.edge] as [number, number]
  return { x: shape.x + s.x + Math.min(0, out[0]), y: shape.y + s.y + Math.min(0, out[1]), width: s.w + Math.abs(out[0]), height: s.h + Math.abs(out[1]) }
}

/** Where a bed is drawn: its symbol rotated about its footprint's centre. */
function bedTransform(shape: RoomShape, p: BedPlace) {
  const f = footprint(p)
  return `translate(${shape.x + f.x + f.w / 2} ${shape.y + f.y + f.h / 2}) rotate(${p.rotation}) translate(${-BED_W / 2} ${-BED_H / 2})`
}
/** The bed's words go on the side away from its head. */
function labelAt(shape: RoomShape, p: BedPlace) {
  const f = footprint(p)
  const cx = shape.x + f.x + f.w / 2
  return p.rotation === 180 ? { x: cx, y: shape.y + f.y - 58, numberY: shape.y + f.y + f.h / 2 - 18 } : { x: cx, y: shape.y + f.y + f.h + 34, numberY: shape.y + f.y + f.h / 2 + 30 }
}
/** The number sits in the middle of the blanket whichever way the bed lies. */
function numberAt(shape: RoomShape, p: BedPlace) {
  const f = footprint(p)
  const shift = { '0': [0, 30], '90': [-30, 14], '180': [0, -18], '270': [30, 14] }[p.rotation] as [number, number]
  return { x: shape.x + f.x + f.w / 2 + shift[0], y: shape.y + f.y + f.h / 2 + shift[1] }
}
const onKey = (e: KeyboardEvent, part: PlanPart, id: string, index?: number) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('activate', part, id, index) } }
</script>

<template>
  <svg
    ref="svg"
    :viewBox="`${-pad} ${-pad} ${floor.width + pad * 2} ${floor.height + pad * 2}`"
    :width="(floor.width + pad * 2) * scale"
    :height="(floor.height + pad * 2) * scale"
    class="block select-none"
    :class="editable && 'touch-none'"
    role="group"
    :aria-label="t('plan.canvas.label')"
  >
    <rect v-if="editable" :x="-pad" :y="-pad" :width="floor.width + pad * 2" :height="floor.height + pad * 2" fill="transparent" @pointerdown="emit('press', 'floor', '', $event)" />
    <slot name="under" />
    <g v-for="room in placed" :key="room.id" :transform="turned(room.id)">
      <g
        :role="editable ? 'button' : undefined"
        :tabindex="editable ? 0 : undefined"
        :aria-label="editable ? t('plan.canvas.room', { room: room.name }) : undefined"
        :aria-pressed="editable ? selectedId === room.id : undefined"
        class="room outline-none"
        :class="editable && 'cursor-grab'"
        :data-plan-room="room.id"
        @pointerdown="editable && emit('press', 'room', room.id, $event)"
        @keydown="editable && onKey($event, 'room', room.id)"
      >
        <rect class="floor" :x="room.shape!.x" :y="room.shape!.y" :width="room.shape!.w" :height="room.shape!.h" :fill="liftedId === room.id ? 'var(--ballpoint-soft)' : 'var(--raised)'" />
        <path v-for="e in EDGES" :key="e" :d="edgePath(room.shape!, e)" stroke="var(--ink)" :stroke-width="WALL" stroke-linecap="square" fill="none" />
        <text :x="names.get(room.id)!.x" :y="names.get(room.id)!.y" :text-anchor="names.get(room.id)!.anchor" :font-size="names.get(room.id)!.size" font-weight="600" fill="var(--ink)">{{ room.name }}</text>
        <text v-if="room.caption" :x="names.get(room.id)!.x" :y="names.get(room.id)!.captionY" :text-anchor="names.get(room.id)!.anchor" font-size="24" fill="var(--ink-muted)">{{ room.caption }}</text>
      </g>
      <g
        v-for="(o, i) in room.shape!.openings"
        :key="i"
        :role="editable ? 'button' : undefined"
        :tabindex="editable ? 0 : undefined"
        :aria-label="editable ? t('plan.canvas.opening', { room: room.name, opening: t(o.kind === 'door' ? 'plan.openings.doorLower' : 'plan.openings.windowLower'), wall: t(`plan.walls.name.${o.edge}`) }) : undefined"
        class="opening outline-none"
        :class="editable && 'cursor-grab'"
        :data-plan-opening="`${room.id}:${i}`"
        @pointerdown.stop="editable && emit('press', 'opening', room.id, $event, i)"
        @keydown="editable && onKey($event, 'opening', room.id, i)"
      >
        <rect v-if="editable" v-bind="openingHit(room.shape!, o)" fill="transparent" />
        <path v-if="o.kind === 'door'" class="mark" :d="doorPath(room.shape!, o)" fill="none" stroke="var(--line-strong)" stroke-width="2" />
        <rect v-else class="mark" v-bind="windowRect(room.shape!, o)" fill="var(--raised)" stroke="var(--ink)" stroke-width="2" />
      </g>
      <g
        v-for="bed in room.beds.filter((b) => b.place)"
        :key="bed.id"
        role="button"
        :tabindex="bed.disabled ? -1 : 0"
        :aria-label="bed.aria"
        :aria-pressed="selectedId === bed.id"
        :aria-disabled="bed.disabled || undefined"
        class="bed outline-none"
        :class="bed.disabled ? 'cursor-default' : editable ? 'cursor-grab' : 'cursor-pointer'"
        :data-plan-bed="bed.id"
        :transform="turned(bed.id)"
        @pointerdown.stop="editable && !bed.disabled && emit('press', 'bed', bed.id, $event)"
        @click="!editable && !bed.disabled && emit('activate', 'bed', bed.id)"
        @keydown="!bed.disabled && onKey($event, 'bed', bed.id)"
      >
        <g :transform="bedTransform(room.shape!, bed.place!)">
          <WardBedShape :state="bed.state" :number="bed.number" :selected="selectedId === bed.id" :show-number="false" />
        </g>
        <text v-if="bed.state !== 'closed'" :x="numberAt(room.shape!, bed.place!).x" :y="numberAt(room.shape!, bed.place!).y" text-anchor="middle" font-size="40" font-weight="600" :fill="bed.state === 'free' ? 'var(--line-strong)' : bed.state === 'leaving' ? 'var(--ink)' : 'var(--on-ballpoint)'" :stroke="bed.state === 'leaving' ? 'var(--ballpoint-soft)' : 'none'" stroke-width="8" paint-order="stroke">{{ bed.number }}</text>
        <text v-if="bed.label" :x="labelAt(room.shape!, bed.place!).x" :y="labelAt(room.shape!, bed.place!).y" text-anchor="middle" font-size="21" font-weight="600" fill="var(--ink)">{{ bed.label }}</text>
        <text v-if="bed.note" :x="labelAt(room.shape!, bed.place!).x" :y="labelAt(room.shape!, bed.place!).y + 28" text-anchor="middle" font-size="20" font-weight="500" :class="bed.noteClass" fill="currentColor">{{ bed.note }}</text>
      </g>
    </g>
    <slot name="over" />
  </svg>
</template>

<style scoped>
.bed:focus-visible :deep(.frame) { stroke: var(--ballpoint); stroke-width: 6; }
.room:focus-visible .floor { stroke: var(--ballpoint); stroke-width: 6; }
.opening[role='button']:hover .mark, .opening:focus-visible .mark { stroke: var(--ballpoint); stroke-width: 4; }
</style>
