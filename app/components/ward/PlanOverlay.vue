<script setup lang="ts">
import { footprint, type BedPlace, type Edge, type RoomShape } from '#shared/types/ward'
import { metres } from '#shared/utils/plan'
import type { PlanDrag, PlanSelection } from '~/composables/usePlanEditor'

/**
 * What the plan editor draws over the plan: the dragged thing's outline, snapping guides, rooms
 * in the way, the selected room's grips and dimensions, a selected bed's distances to the walls,
 * and the invisible zones that resize and turn. It draws; the page starts the gestures.
 */
const { scale, drag, selected, shape, bed, shapes } = defineProps<{
  /** Pixels per centimetre: lines and words keep their size on screen at any zoom. */
  scale: number
  drag: PlanDrag | null
  selected: PlanSelection | null
  /** The selected room's shape (also when one of its doors or windows is selected). */
  shape: RoomShape | null
  /** The selected bed's place and its room's shape. */
  bed?: { place: BedPlace; shape: RoomShape }
  /** Every room's shape, to outline the ones in the way. */
  shapes: Record<string, RoomShape | null>
}>()
const emit = defineEmits<{
  /** A press just outside a corner: turn this room or bed. `cursor` is the corner's, kept while turning. */
  rotate: [kind: 'room' | 'bed', id: string, event: PointerEvent, cursor: string]
  /** A press on a wall or corner of the selected room: resize it. `cursor` is the grip's, kept while resizing. */
  resize: [edges: Edge[], event: PointerEvent, cursor: string]
}>()

const px = (n: number) => n / scale
const isRoom = computed(() => selected?.kind === 'room')
/** The turn being dragged. */
const spin = computed(() => (drag?.kind === 'rotate' && drag.spin ? drag.spin : null))
/** The angle in whole degrees, shown in the middle of what is turning. */
const spinLabel = computed(() => (spin.value ? `${Math.round(((spin.value.angle % 360) + 540) % 360 - 180)}°` : ''))
const ghostBed = computed(() => (drag?.kind === 'bed' || drag?.kind === 'rotate' ? drag.ghost : null))
const blockedShapes = computed(() => (drag?.blocked ?? []).map((id) => shapes[id]).filter((r): r is RoomShape => !!r))

/** Grips on the selected room's walls and corners: drag to resize. */
const handles = computed(() => {
  const s = shape
  if (!s || !isRoom.value) return []
  const th = px(22)
  const inside = 8
  const corner = px(28)
  /** `part` names the wall or corner for a screen reader: "Потягніть верхню стіну, щоб змінити розмір палати". */
  const grip = (part: 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se', cursor: string, x: number, y: number, w: number, h: number) => ({
    edges: part.split('') as Edge[], cursor, x, y, w, h, label: t('plan.editor.resize', { part: t(`plan.editor.handles.${part}`) }),
  })
  return [
    grip('n', 'ns-resize', s.x + corner / 2, s.y - th, s.w - corner, th + inside),
    grip('s', 'ns-resize', s.x + corner / 2, s.y + s.h - inside, s.w - corner, th + inside),
    grip('w', 'ew-resize', s.x - th, s.y + corner / 2, th + inside, s.h - corner),
    grip('e', 'ew-resize', s.x + s.w - inside, s.y + corner / 2, th + inside, s.h - corner),
    grip('nw', 'nwse-resize', s.x - corner / 2, s.y - corner / 2, corner, corner),
    grip('ne', 'nesw-resize', s.x + s.w - corner / 2, s.y - corner / 2, corner, corner),
    grip('sw', 'nesw-resize', s.x - corner / 2, s.y + s.h - corner / 2, corner, corner),
    grip('se', 'nwse-resize', s.x + s.w - corner / 2, s.y + s.h - corner / 2, corner, corner),
  ]
})
/**
 * A curved two-headed arrow for the cursor, as in drawing tools, turned to face out of each
 * corner. Black on a white halo so it reads on any floor; the cursor is the system's, not ours.
 */
function rotateCursor(degrees: number) {
  const arc = 'M6 17 A11 11 0 0 1 17 6'
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><g transform='rotate(${degrees} 12 12)'>`
    + `<path d='${arc}' fill='none' stroke='white' stroke-width='4.5' stroke-linecap='round'/>`
    + `<path d='${arc}' fill='none' stroke='black' stroke-width='1.6'/>`
    + `<path d='M2.5 15 L9.5 15 L6 19.5 Z M15 2.5 L15 9.5 L19.5 6 Z' fill='black' stroke='white' stroke-width='1' stroke-linejoin='round'/></g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, grab`
}
const ROTATE_CURSOR = { nw: rotateCursor(0), ne: rotateCursor(90), se: rotateCursor(180), sw: rotateCursor(270) }
/** Just outside each corner of the selected room or bed: press and drag round to turn it. */
const rotateZones = computed(() => {
  if (drag && drag.kind !== 'rotate') return []
  const s = selected
  let rect: { x: number; y: number; w: number; h: number } | null = null
  let kind: 'room' | 'bed' = 'room'
  if (s?.kind === 'room' && shape) rect = shape
  else if (bed) {
    const f = footprint(bed.place)
    rect = { x: bed.shape.x + f.x, y: bed.shape.y + f.y, w: f.w, h: f.h }
    kind = 'bed'
  }
  if (!rect || !s) return []
  // Rooms keep their corner grips for resizing; the turn zone starts where the grip ends.
  const z = px(kind === 'room' ? 34 : 22)
  return (['nw', 'ne', 'se', 'sw'] as const).map((corner) => ({
    corner, kind, id: s.id,
    x: corner.endsWith('w') ? rect.x - z : rect.x + rect.w,
    y: corner.startsWith('n') ? rect.y - z : rect.y + rect.h,
    w: z, h: z,
    label: t(kind === 'room' ? 'plan.editor.rotateRoom' : 'plan.editor.rotateBed'),
  }))
})

/** The visible grip: a short bar in the middle of each wall, a square on each corner. */
const grips = computed(() => {
  const s = shape
  if (!s || !isRoom.value) return []
  const long = Math.min(px(36), s.w / 3, s.h / 3)
  const thick = px(6)
  const k = px(10)
  const active = drag?.kind === 'wall' ? drag.edges : []
  return [
    { x: s.x + s.w / 2 - long / 2, y: s.y - thick / 2, w: long, h: thick, on: active.includes('n') && active.length === 1 },
    { x: s.x + s.w / 2 - long / 2, y: s.y + s.h - thick / 2, w: long, h: thick, on: active.includes('s') && active.length === 1 },
    { x: s.x - thick / 2, y: s.y + s.h / 2 - long / 2, w: thick, h: long, on: active.includes('w') && active.length === 1 },
    { x: s.x + s.w - thick / 2, y: s.y + s.h / 2 - long / 2, w: thick, h: long, on: active.includes('e') && active.length === 1 },
    ...[[s.x, s.y, 'nw'], [s.x + s.w, s.y, 'ne'], [s.x, s.y + s.h, 'sw'], [s.x + s.w, s.y + s.h, 'se']].map(([x, y, c]) => ({ x: Number(x) - k / 2, y: Number(y) - k / 2, w: k, h: k, on: active.length === 2 && active.every((e) => String(c).includes(e)) })),
  ]
})
/** Dimension lines, as on a drawing: the selected room's width above it and depth to its left. */
const dims = computed(() => {
  const s = shape
  if (!s || !isRoom.value || spin.value) return null
  const off = px(26)
  const tick = px(6)
  return { s, off, tick, font: px(13), w: metres(s.w), h: metres(s.h) }
})
/** A selected bed shows how far it stands from the two nearest walls. */
const bedDims = computed(() => {
  const b = bed
  if (!b || drag) return null
  const f = footprint(b.place)
  const s = b.shape
  const right = s.w - f.x - f.w
  const bottom = s.h - f.y - f.h
  const horizontal = f.x <= right ? { from: s.x, to: s.x + f.x, value: f.x } : { from: s.x + f.x + f.w, to: s.x + s.w, value: right }
  const vertical = f.y <= bottom ? { from: s.y, to: s.y + f.y, value: f.y } : { from: s.y + f.y + f.h, to: s.y + s.h, value: bottom }
  // The numbers sit by the bed's own edge, clear of the room's name in the corner.
  const fromTop = vertical.from === s.y
  return {
    cx: s.x + f.x + f.w / 2, cy: s.y + f.y + f.h / 2, horizontal, vertical, font: px(12),
    hx: (horizontal.from + horizontal.to) / 2, hy: s.y + f.y + f.h / 2 - px(5),
    vx: s.x + f.x + f.w + px(5), vy: fromTop ? s.y + f.y + px(14) : s.y + f.y + f.h - px(4),
  }
})
</script>

<template>
  <g>
    <g pointer-events="none">
      <rect v-if="drag?.target" v-bind="{ x: drag.target.x, y: drag.target.y, width: drag.target.w, height: drag.target.h }" fill="none" stroke="var(--ballpoint)" :stroke-width="px(2)" :stroke-dasharray="`${px(7)} ${px(5)}`" />
      <text v-if="spin" :x="spin.x" :y="spin.y + px(6)" text-anchor="middle" :font-size="px(18)" font-weight="600" fill="var(--ballpoint)" paint-order="stroke" stroke="var(--paper)" :stroke-width="px(5)" class="tabular-nums">{{ spinLabel }}</text>
      <rect v-for="(b, i) in blockedShapes" :key="`b${i}`" v-bind="{ x: b.x, y: b.y, width: b.w, height: b.h }" fill="none" stroke="var(--marigold)" :stroke-width="px(4)" />
      <rect v-if="ghostBed" v-bind="{ x: ghostBed.x, y: ghostBed.y, width: ghostBed.w, height: ghostBed.h }" fill="none" stroke="var(--line-strong)" :stroke-width="px(1.5)" :stroke-dasharray="`${px(5)} ${px(4)}`" />
      <template v-for="(g, i) in drag?.guides ?? []" :key="`g${i}`">
        <line v-if="g.axis === 'x'" :x1="g.at" :x2="g.at" :y1="g.from - (g.wall ? 0 : px(16))" :y2="g.to + (g.wall ? 0 : px(16))" stroke="var(--ballpoint)" :stroke-width="g.wall ? px(5) : px(1.5)" :stroke-dasharray="g.wall ? undefined : `${px(5)} ${px(4)}`" />
        <line v-else :y1="g.at" :y2="g.at" :x1="g.from - (g.wall ? 0 : px(16))" :x2="g.to + (g.wall ? 0 : px(16))" stroke="var(--ballpoint)" :stroke-width="g.wall ? px(5) : px(1.5)" :stroke-dasharray="g.wall ? undefined : `${px(5)} ${px(4)}`" />
      </template>
      <template v-if="isRoom && shape && !spin">
        <rect :x="shape.x" :y="shape.y" :width="shape.w" :height="shape.h" fill="none" stroke="var(--ballpoint)" :stroke-width="px(2)" />
        <rect v-for="(g, i) in grips" :key="`k${i}`" v-bind="{ x: g.x, y: g.y, width: g.w, height: g.h }" :rx="px(2)" :fill="g.on ? 'var(--ballpoint)' : 'var(--paper)'" stroke="var(--ballpoint)" :stroke-width="px(2)" />
      </template>
      <g v-if="dims" fill="var(--ink-muted)" :font-size="dims.font" font-weight="500" class="tabular-nums">
        <path :d="`M${dims.s.x} ${dims.s.y - dims.off} H${dims.s.x + dims.s.w} M${dims.s.x} ${dims.s.y - dims.off - dims.tick} V${dims.s.y - dims.off + dims.tick} M${dims.s.x + dims.s.w} ${dims.s.y - dims.off - dims.tick} V${dims.s.y - dims.off + dims.tick}`" stroke="var(--ink-muted)" :stroke-width="px(1)" fill="none" />
        <text :x="dims.s.x + dims.s.w / 2" :y="dims.s.y - dims.off - px(5)" text-anchor="middle" paint-order="stroke" stroke="var(--sheet)" :stroke-width="px(4)">{{ dims.w }}</text>
        <path :d="`M${dims.s.x - dims.off} ${dims.s.y} V${dims.s.y + dims.s.h} M${dims.s.x - dims.off - dims.tick} ${dims.s.y} H${dims.s.x - dims.off + dims.tick} M${dims.s.x - dims.off - dims.tick} ${dims.s.y + dims.s.h} H${dims.s.x - dims.off + dims.tick}`" stroke="var(--ink-muted)" :stroke-width="px(1)" fill="none" />
        <text :x="dims.s.x - dims.off - px(5)" :y="dims.s.y + dims.s.h / 2" text-anchor="middle" :transform="`rotate(-90 ${dims.s.x - dims.off - px(5)} ${dims.s.y + dims.s.h / 2})`" paint-order="stroke" stroke="var(--sheet)" :stroke-width="px(4)">{{ dims.h }}</text>
      </g>
      <g v-if="bedDims && bedDims.horizontal.value > 0" fill="var(--ballpoint)" :font-size="bedDims.font" font-weight="600" class="tabular-nums">
        <path :d="`M${bedDims.horizontal.from} ${bedDims.cy} H${bedDims.horizontal.to}`" stroke="var(--ballpoint)" :stroke-width="px(1)" :stroke-dasharray="`${px(3)} ${px(3)}`" />
        <text :x="bedDims.hx" :y="bedDims.hy" text-anchor="middle" paint-order="stroke" stroke="var(--raised)" :stroke-width="px(4)">{{ bedDims.horizontal.value }}</text>
      </g>
      <g v-if="bedDims && bedDims.vertical.value > 0" fill="var(--ballpoint)" :font-size="bedDims.font" font-weight="600" class="tabular-nums">
        <path :d="`M${bedDims.cx} ${bedDims.vertical.from} V${bedDims.vertical.to}`" stroke="var(--ballpoint)" :stroke-width="px(1)" :stroke-dasharray="`${px(3)} ${px(3)}`" />
        <text :x="bedDims.vx" :y="bedDims.vy" paint-order="stroke" stroke="var(--raised)" :stroke-width="px(4)">{{ bedDims.vertical.value }}</text>
      </g>
    </g>
    <rect
      v-for="r in rotateZones"
      :key="`r-${r.corner}`"
      v-bind="{ x: r.x, y: r.y, width: r.w, height: r.h }"
      fill="transparent"
      :style="{ cursor: ROTATE_CURSOR[r.corner] }"
      :data-plan-rotate="r.corner"
      :aria-label="r.label"
      @pointerdown.stop="emit('rotate', r.kind, r.id, $event, ROTATE_CURSOR[r.corner])"
    />
    <rect
      v-for="h in handles"
      :key="h.edges.join('')"
      v-bind="{ x: h.x, y: h.y, width: h.w, height: h.h }"
      fill="transparent"
      :style="{ cursor: h.cursor }"
      :data-plan-handle="h.edges.join('')"
      :aria-label="h.label"
      @pointerdown.stop="emit('resize', h.edges, $event, h.cursor)"
    />
  </g>
</template>
