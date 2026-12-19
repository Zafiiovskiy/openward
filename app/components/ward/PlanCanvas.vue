<script setup lang="ts">
import type { BedState } from '#shared/types/board'
import { BED_H, BED_W, footprint, type BedPlace, type Edge, type FloorPlan, type Opening, type RoomShape } from '#shared/types/ward'

/**
 * The floor plan drawn in SVG, in centimetres: walls with door and window openings, rooms'
 * names, and beds with the same symbol as the rooms view. Used by the bed board (to act on a
 * bed) and by the plan editor (to move rooms and beds); it draws, the caller decides what
 * a press means.
 */
export interface PlanBed { id: string; number: number; state: BedState; place: BedPlace | null; label?: string; note?: string; noteClass?: string; aria: string; disabled?: boolean }
export interface PlanRoom { id: string; name: string; caption?: string; shape: RoomShape | null; beds: PlanBed[] }

const { floor, rooms, selectedId = null, scale, editable = false } = defineProps<{
  floor: FloorPlan
  rooms: PlanRoom[]
  selectedId?: string | null
  /** Pixels per centimetre. */
  scale: number
  editable?: boolean
}>()
const emit = defineEmits<{ press: [kind: 'room' | 'bed', id: string, event: PointerEvent]; activate: [kind: 'room' | 'bed', id: string] }>()
const svg = ref<SVGSVGElement>()
defineExpose({ svg })

const WALL = 10
const PAD = 40
const placed = computed(() => rooms.filter((r) => r.shape))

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

/** A door's leaf and swing, opening into the room. */
function doorPath(shape: RoomShape, o: Opening) {
  const r = o.width
  if (o.edge === 'n') { const x = shape.x + o.offset; const y = shape.y; return `M${x} ${y} L${x} ${y + r} A${r} ${r} 0 0 0 ${x + r} ${y}` }
  if (o.edge === 's') { const x = shape.x + o.offset + o.width; const y = shape.y + shape.h; return `M${x} ${y} L${x} ${y - r} A${r} ${r} 0 0 0 ${x - r} ${y}` }
  if (o.edge === 'w') { const x = shape.x; const y = shape.y + o.offset + o.width; return `M${x} ${y} L${x + r} ${y} A${r} ${r} 0 0 0 ${x} ${y - r}` }
  const x = shape.x + shape.w; const y = shape.y + o.offset; return `M${x} ${y} L${x - r} ${y} A${r} ${r} 0 0 0 ${x} ${y + r}`
}
function windowRect(shape: RoomShape, o: Opening) {
  if (o.edge === 'n' || o.edge === 's') return { x: shape.x + o.offset, y: (o.edge === 'n' ? shape.y : shape.y + shape.h) - WALL / 2, w: o.width, h: WALL }
  return { x: (o.edge === 'w' ? shape.x : shape.x + shape.w) - WALL / 2, y: shape.y + o.offset, w: WALL, h: o.width }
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
const onKey = (e: KeyboardEvent, kind: 'room' | 'bed', id: string) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('activate', kind, id) } }
</script>

<template>
  <svg
    ref="svg"
    :viewBox="`${-PAD} ${-PAD} ${floor.width + PAD * 2} ${floor.height + PAD * 2}`"
    :width="(floor.width + PAD * 2) * scale"
    :height="(floor.height + PAD * 2) * scale"
    class="block touch-none select-none"
    role="group"
    aria-label="План поверху"
  >
    <rect v-if="editable" :x="0" :y="0" :width="floor.width" :height="floor.height" fill="none" stroke="var(--line-strong)" stroke-width="2" stroke-dasharray="20 14" />
    <g v-for="room in placed" :key="room.id">
      <g
        :role="editable ? 'button' : undefined"
        :tabindex="editable ? 0 : undefined"
        :aria-label="editable ? `${room.name}. Перетягніть, щоб пересунути` : undefined"
        :class="editable && 'cursor-move'"
        @pointerdown="editable && emit('press', 'room', room.id, $event)"
        @keydown="editable && onKey($event, 'room', room.id)"
      >
        <rect :x="room.shape!.x" :y="room.shape!.y" :width="room.shape!.w" :height="room.shape!.h" fill="var(--raised)" :stroke="selectedId === room.id ? 'var(--ballpoint)' : 'none'" stroke-width="6" />
        <path v-for="e in EDGES" :key="e" :d="edgePath(room.shape!, e)" stroke="var(--ink)" :stroke-width="WALL" stroke-linecap="square" fill="none" />
        <template v-for="(o, i) in room.shape!.openings" :key="i">
          <path v-if="o.kind === 'door'" :d="doorPath(room.shape!, o)" fill="none" stroke="var(--line-strong)" stroke-width="2" />
          <g v-else>
            <rect v-bind="{ x: windowRect(room.shape!, o).x, y: windowRect(room.shape!, o).y, width: windowRect(room.shape!, o).w, height: windowRect(room.shape!, o).h }" fill="var(--raised)" stroke="var(--ink)" stroke-width="2" />
          </g>
        </template>
        <text :x="room.shape!.x + 24" :y="room.shape!.y + 46" font-size="30" font-weight="600" fill="var(--ink)">{{ room.name }}</text>
        <text v-if="room.caption" :x="room.shape!.x + 24" :y="room.shape!.y + 80" font-size="24" fill="var(--muted)">{{ room.caption }}</text>
      </g>
      <g
        v-for="bed in room.beds.filter((b) => b.place)"
        :key="bed.id"
        role="button"
        :tabindex="bed.disabled ? -1 : 0"
        :aria-label="bed.aria"
        :aria-pressed="selectedId === bed.id"
        :aria-disabled="bed.disabled || undefined"
        class="outline-none"
        :class="bed.disabled ? 'cursor-default' : editable ? 'cursor-move' : 'cursor-pointer'"
        @pointerdown.stop="editable && !bed.disabled && emit('press', 'bed', bed.id, $event)"
        @click="!editable && !bed.disabled && emit('activate', 'bed', bed.id)"
        @keydown="!bed.disabled && onKey($event, 'bed', bed.id)"
      >
        <g :transform="bedTransform(room.shape!, bed.place!)">
          <WardBedShape :state="bed.state" :number="bed.number" :selected="selectedId === bed.id" :show-number="false" />
        </g>
        <text v-if="bed.state !== 'closed'" :x="labelAt(room.shape!, bed.place!).x" :y="labelAt(room.shape!, bed.place!).numberY" text-anchor="middle" font-size="40" font-weight="600" :fill="bed.state === 'free' ? 'var(--line-strong)' : bed.state === 'leaving' ? 'var(--ink)' : 'var(--on-ballpoint)'" :stroke="bed.state === 'leaving' ? 'var(--ballpoint-soft)' : 'none'" stroke-width="8" paint-order="stroke">{{ bed.number }}</text>
        <text v-if="bed.label" :x="labelAt(room.shape!, bed.place!).x" :y="labelAt(room.shape!, bed.place!).y" text-anchor="middle" font-size="21" font-weight="600" fill="var(--ink)">{{ bed.label }}</text>
        <text v-if="bed.note" :x="labelAt(room.shape!, bed.place!).x" :y="labelAt(room.shape!, bed.place!).y + 28" text-anchor="middle" font-size="20" font-weight="500" :class="bed.noteClass" fill="currentColor">{{ bed.note }}</text>
      </g>
    </g>
  </svg>
</template>

<style scoped>
g[role='button']:focus-visible :deep(.frame) { stroke: var(--ballpoint); stroke-width: 6; }
</style>
