<script setup lang="ts">
import { Maximize, Minus, Plus, Redo2, RotateCw, Undo2 } from 'lucide-vue-next'
import { BED_STATE_LABEL } from '~/utils/beds'
import { footprint, type BedPlace, type Edge, type FloorPlan, type LayoutWarning, type RoomShape, type WardSetup } from '#shared/types/ward'
import { WALL_LABEL, usePlanEditor } from '~/composables/usePlanEditor'
import type { PlanRoom } from '~/components/ward/PlanCanvas.vue'

definePageMeta({ can: 'settings.manage' })
useHead({ title: 'План поверху' })

/**
 * Settings › План поверху: place the ward's rooms, beds, doors and windows. Rooms stick to
 * each other's walls and never overlap; beds stay inside their room; a room grows when its
 * beds need it. Every change can be undone, and nothing is saved until "Зберегти".
 */
const toast = useToast()
const { confirm } = useConfirm()
const { data: ward, refresh } = await useFetch<WardSetup>('/api/ward')
const box = ref<HTMLElement>()
const editor = usePlanEditor(ward, box)
const { layout, selected, drag, scale, note, issues, dirty, past, future, rooms } = editor
onMounted(editor.fit)

const problem = ref('')
const savedWarnings = ref<LayoutWarning[]>([])

const planRooms = computed<PlanRoom[]>(() => rooms.value.map((r) => ({
  id: r.id, name: r.name, shape: layout.value.rooms[r.id] ?? null,
  beds: r.beds.filter((b) => !b.archived).map((b) => ({
    id: b.id, number: b.number, state: !b.inUse ? 'closed' : b.occupied ? 'occupied' : 'free', place: layout.value.beds[b.id] ?? null,
    aria: `${r.name}, ліжко ${b.number}. Перетягніть, щоб пересунути в межах палати; R повертає`,
  })),
})))

/* ---- what is selected ---- */
const selRoomId = computed(() => (selected.value && selected.value.kind !== 'bed' ? selected.value.id : null))
const selRoom = computed(() => rooms.value.find((r) => r.id === selRoomId.value))
const roomShape = computed(() => (selRoomId.value ? layout.value.rooms[selRoomId.value] ?? null : null))
const selBed = computed(() => {
  const s = selected.value
  if (s?.kind !== 'bed') return undefined
  const room = editor.roomOfBed(s.id)
  const bed = room?.beds.find((b) => b.id === s.id)
  const place = layout.value.beds[s.id]
  return room && bed && place ? { room, bed, place, shape: layout.value.rooms[room.id]! } : undefined
})
const selOpening = computed(() => {
  const s = selected.value
  if (s?.kind !== 'opening' || !roomShape.value) return undefined
  const o = roomShape.value.openings[s.index]
  return o ? { index: s.index, o } : undefined
})
const liftedId = computed(() => (drag.value?.kind === 'room' || drag.value?.kind === 'bed' ? drag.value.id : null))
/** The turn being dragged, drawn on the canvas as it goes. */
const spin = computed(() => (drag.value?.kind === 'rotate' && drag.value.spin ? { id: drag.value.id, ...drag.value.spin } : null))
/** The angle in whole degrees, shown in the middle of what is turning. */
const spinLabel = computed(() => (spin.value ? `${Math.round(((spin.value.angle % 360) + 540) % 360 - 180)}°` : ''))
const highlightId = computed(() => (selected.value?.kind === 'opening' ? null : selected.value?.id ?? null))

/* ---- the panel's choices ---- */
const WALLS = (['n', 'e', 's', 'w'] as const).map((value) => ({ value, label: WALL_LABEL[value] }))
const WALL_ON: Record<Edge, string> = { n: 'верхній', e: 'правій', s: 'нижній', w: 'лівій' }
const CORNER_FROM: Record<Edge, string> = { n: 'від лівого кута', s: 'від лівого кута', e: 'від верхнього кута', w: 'від верхнього кута' }
const openingName = (kind: 'door' | 'window') => (kind === 'door' ? 'Двері' : 'Вікно')
const openingWall = computed({
  get: () => selOpening.value?.o.edge ?? 'n',
  set: (edge: Edge) => { if (selRoomId.value && selOpening.value) editor.setOpening(selRoomId.value, selOpening.value.index, { edge }) },
})
/** Which side the door's hinges are on, in words for its wall. */
const hingeOptions = computed(() => {
  const e = selOpening.value?.o.edge
  return e === 'n' || e === 's' ? [{ value: 'start', label: 'Ліворуч' }, { value: 'end', label: 'Праворуч' }] : [{ value: 'start', label: 'Вгорі' }, { value: 'end', label: 'Внизу' }]
})
const hinge = computed({
  get: () => { const o = selOpening.value?.o; return o && ((o.edge === 'n' || o.edge === 'e') !== Boolean(o.flip)) ? 'start' : 'end' },
  set: (side: string) => {
    const o = selOpening.value?.o
    if (!o || !selRoomId.value) return
    const naturalStart = o.edge === 'n' || o.edge === 'e'
    editor.setOpening(selRoomId.value, selOpening.value!.index, { flip: (side === 'start') !== naturalStart })
  },
})
const bedHead = computed({
  get: () => (selBed.value ? editor.headOf(selBed.value.place.rotation) : 'n'),
  set: (edge: Edge) => { if (selBed.value) editor.turn(selBed.value.bed.id, edge) },
})
const arrangeWall = ref<Edge>('n')
watch(selRoomId, (id) => {
  const first = id ? (editor.bedsOf.value[id] ?? []).map((b) => layout.value.beds[b]).find(Boolean) : null
  arrangeWall.value = first ? editor.headOf(first.rotation) : 'n'
})

/* ---- drawing helpers for the editor's layers ---- */
const px = (n: number) => n / scale.value
/** Grips on the selected room's walls and corners: drag to resize. */
const handles = computed(() => {
  const s = roomShape.value
  if (!s || selected.value?.kind !== 'room') return []
  const t = px(22)
  const inside = 8
  const corner = px(28)
  return [
    { edges: ['n'] as Edge[], cursor: 'ns-resize', x: s.x + corner / 2, y: s.y - t, w: s.w - corner, h: t + inside, label: 'верхню стіну' },
    { edges: ['s'] as Edge[], cursor: 'ns-resize', x: s.x + corner / 2, y: s.y + s.h - inside, w: s.w - corner, h: t + inside, label: 'нижню стіну' },
    { edges: ['w'] as Edge[], cursor: 'ew-resize', x: s.x - t, y: s.y + corner / 2, w: t + inside, h: s.h - corner, label: 'ліву стіну' },
    { edges: ['e'] as Edge[], cursor: 'ew-resize', x: s.x + s.w - inside, y: s.y + corner / 2, w: t + inside, h: s.h - corner, label: 'праву стіну' },
    { edges: ['n', 'w'] as Edge[], cursor: 'nwse-resize', x: s.x - corner / 2, y: s.y - corner / 2, w: corner, h: corner, label: 'лівий верхній кут' },
    { edges: ['n', 'e'] as Edge[], cursor: 'nesw-resize', x: s.x + s.w - corner / 2, y: s.y - corner / 2, w: corner, h: corner, label: 'правий верхній кут' },
    { edges: ['s', 'w'] as Edge[], cursor: 'nesw-resize', x: s.x - corner / 2, y: s.y + s.h - corner / 2, w: corner, h: corner, label: 'лівий нижній кут' },
    { edges: ['s', 'e'] as Edge[], cursor: 'nwse-resize', x: s.x + s.w - corner / 2, y: s.y + s.h - corner / 2, w: corner, h: corner, label: 'правий нижній кут' },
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
  if (drag.value && drag.value.kind !== 'rotate') return []
  const s = selected.value
  let rect: { x: number; y: number; w: number; h: number } | null = null
  let kind: 'room' | 'bed' = 'room'
  if (s?.kind === 'room' && roomShape.value) rect = roomShape.value
  else if (selBed.value) {
    const f = footprint(selBed.value.place)
    rect = { x: selBed.value.shape.x + f.x, y: selBed.value.shape.y + f.y, w: f.w, h: f.h }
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
    label: kind === 'room' ? `Потягніть по колу, щоб повернути палату` : `Потягніть по колу, щоб повернути ліжко`,
  }))
})

/** While something is dragged the cursor keeps its shape, whatever the pointer passes over. */
const turningFrom = ref<keyof typeof ROTATE_CURSOR>('nw')
const resizingWith = ref('ew-resize')
const dragCursor = computed(() => (drag.value?.kind === 'rotate' ? ROTATE_CURSOR[turningFrom.value] : drag.value?.kind === 'wall' ? resizingWith.value : 'grabbing'))

/** The visible grip: a short bar in the middle of each wall, a square on each corner. */
const grips = computed(() => {
  const s = roomShape.value
  if (!s || selected.value?.kind !== 'room') return []
  const long = Math.min(px(36), s.w / 3, s.h / 3)
  const thick = px(6)
  const k = px(10)
  const active = drag.value?.kind === 'wall' ? drag.value.edges : []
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
  const s = roomShape.value
  if (!s || selected.value?.kind !== 'room' || spin.value) return null
  const off = px(26)
  const tick = px(6)
  return { s, off, tick, font: px(13), w: `${(s.w / 100).toLocaleString('uk-UA')} м`, h: `${(s.h / 100).toLocaleString('uk-UA')} м` }
})
/** A selected bed shows how far it stands from the two nearest walls. */
const bedDims = computed(() => {
  const b = selBed.value
  if (!b || drag.value) return null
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
const ghostRoom = computed(() => (drag.value?.kind === 'room' ? drag.value.ghost : null))
const ghostBed = computed(() => (drag.value?.kind === 'bed' || drag.value?.kind === 'rotate' ? drag.value.ghost : null))
const blockedShapes = computed(() => (drag.value?.blocked ?? []).map((id) => layout.value.rooms[id]).filter((r): r is RoomShape => !!r))
/** A metre on screen, for the scale bar. */
const metre = computed(() => Math.round(100 * scale.value))
const floorSize = computed(() => `${(layout.value.floorPlan.width / 100).toLocaleString('uk-UA')} × ${(layout.value.floorPlan.height / 100).toLocaleString('uk-UA')} м`)
const placedRooms = computed(() => rooms.value.filter((r) => layout.value.rooms[r.id]).length)
const placedBeds = computed(() => Object.values(layout.value.beds).filter(Boolean).length)

/** One line under the toolbar: what you can do now, or why the plan just held something back. */
const hint = computed(() => {
  const s = selected.value
  if (!s) return 'Перетягніть палату: вона прилипне до стіни сусідньої і не заїде на неї. Порожнє місце тягне весь план.'
  if (s.kind === 'room') return 'Тягніть стіну чи кут, щоб змінити розмір; трохи за кутом, щоб повернути. Сусідні палати посунуться разом. R повертає, стрілки зсувають.'
  if (s.kind === 'bed') return 'Ліжко рухається лише в межах своєї палати і не заходить на інші ліжка. Тягніть трохи за кутом або натисніть R, щоб повернути.'
  return 'Тягніть уздовж стін, щоб переставити, зокрема на іншу стіну. Delete прибирає.'
})

/* ---- saving ---- */
async function suggest() {
  if (!(await confirm({ title: 'Розставити автоматично?', text: 'Усі палати стануть уздовж коридору, ліжка — уздовж стін. Поточне розташування можна повернути кнопкою «Скасувати дію».', confirmLabel: 'Розставити' }))) return
  const s = await $fetch<{ floorPlan: FloorPlan; rooms: { id: string; shape: RoomShape }[]; beds: { id: string; place: BedPlace }[] }>('/api/ward/layout-suggestion')
  editor.commit({ floorPlan: s.floorPlan, rooms: Object.fromEntries(s.rooms.map((r) => [r.id, r.shape])), beds: Object.fromEntries(s.beds.map((b) => [b.id, b.place])) })
  editor.select(null)
  nextTick(editor.fit)
}
async function discard() {
  if (!(await confirm({ title: 'Скасувати зміни?', text: 'План повернеться до останнього збереженого. Цього не можна буде повернути.', confirmLabel: 'Скасувати зміни', cancelLabel: 'Залишити', danger: true }))) return
  editor.discard()
}
const saving = ref(false)
async function save() {
  problem.value = ''
  savedWarnings.value = []
  saving.value = true
  try {
    const body = {
      floorPlan: layout.value.floorPlan,
      rooms: Object.entries(layout.value.rooms).map(([id, shape]) => ({ id, shape })),
      beds: Object.entries(layout.value.beds).map(([id, place]) => ({ id, place })),
    }
    const result = await $fetch<{ message: string; warnings: LayoutWarning[] }>('/api/ward/layout', { method: 'PUT', body })
    toast.success(result.message)
    savedWarnings.value = result.warnings
    editor.markSaved()
    await refresh()
  } catch (error) {
    const items = apiErrors(error)
    problem.value = items.map((e) => e.message).join(' ') || GENERIC_ERROR
    const first = items.find((e) => e.field?.startsWith('beds.') || e.field?.startsWith('rooms.'))?.field
    if (first) editor.select({ kind: first.startsWith('beds.') ? 'bed' : 'room', id: first.split('.')[1]! })
  } finally {
    saving.value = false
  }
}
onBeforeRouteLeave(async () => {
  if (!dirty.value) return true
  return confirm({ title: 'Піти без збереження?', text: 'Зміни плану не збережуться.', confirmLabel: 'Піти без збереження', cancelLabel: 'Залишитися', danger: true })
})
</script>

<template>
  <AppPage title="План поверху" :back="{ to: '/settings/rooms', label: 'Палати та ліжка' }">
    <template #subtitle>
      <span>{{ placedRooms }} з {{ rooms.length }} палат на плані, {{ placedBeds }} ліжок, поверх {{ floorSize }}</span>
      <span v-if="dirty" class="font-medium text-mari-ink">Є незбережені зміни</span>
    </template>
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex gap-1">
          <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Скасувати дію" title="Скасувати дію (Ctrl+Z)" :disabled="!past.length" @click="editor.undo"><Undo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
          <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Повторити дію" title="Повторити дію (Ctrl+Shift+Z)" :disabled="!future.length" @click="editor.redo"><Redo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        </div>
        <UiButton size="sm" class="h-11" @click="suggest">Розставити автоматично</UiButton>
        <UiButton v-if="dirty" size="sm" class="h-11" @click="discard">Скасувати зміни</UiButton>
        <UiButton variant="primary" size="sm" class="h-11" :disabled="saving || !dirty || issues.errors.length > 0" @click="save">Зберегти</UiButton>
      </div>
    </template>

    <div class="flex flex-col gap-4">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiAlert v-else-if="savedWarnings.length" tone="info">Збережено. Варто перевірити: {{ savedWarnings.map((w) => w.message).join(' ') }}</UiAlert>

      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <!-- The drawing board: toolbar, status line, canvas. -->
        <section class="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line" aria-label="Креслення поверху" @keydown="editor.onKey">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper px-3 py-2">
            <div class="flex items-center gap-1" role="group" aria-label="Масштаб">
              <UiButton size="sm" variant="quiet" class="h-11 w-11 px-0 text-ink" aria-label="Зменшити план" @click="editor.zoom(1 / 1.25)"><Minus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
              <UiButton size="sm" variant="quiet" class="h-11 w-11 px-0 text-ink" aria-label="Збільшити план" @click="editor.zoom(1.25)"><Plus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
              <UiButton size="sm" variant="quiet" class="h-11" @click="editor.fit"><Maximize :size="16" :stroke-width="1.75" aria-hidden="true" />Весь поверх</UiButton>
            </div>
            <div class="flex items-center gap-2 text-[13px] text-muted" aria-hidden="true">
              <span class="block h-2 border-x-2 border-b-2 border-ink" :style="{ width: `${metre}px` }" />
              1 м
            </div>
          </div>
          <p
            class="min-h-11 border-b border-line px-4 py-2.5 text-[15px] leading-[22px]"
            :class="note?.tone === 'stop' ? 'bg-mari text-on-mari font-medium' : note ? 'bg-bp-soft text-ink' : 'bg-paper text-muted'"
            role="status"
            aria-live="polite"
          >
            {{ note?.text ?? hint }}
          </p>
          <div
            ref="box"
            class="plan-board relative flex max-h-[min(68vh,720px)] min-h-[300px] overflow-auto bg-sheet"
            :class="drag && 'dragging'"
            :style="{ '--drag-cursor': dragCursor }"
            @wheel="editor.onWheel"
          >
            <WardPlanCanvas
              class="m-auto"
              :floor="layout.floorPlan"
              :rooms="planRooms"
              :selected-id="highlightId"
              :lifted-id="liftedId"
              :spin="spin"
              :scale="scale"
              :pad="editor.pad.value"
              editable
              @press="editor.press"
              @activate="(part, id, index) => editor.select(editor.selectionFor(part, id, index))"
            >
              <template #under>
                <defs>
                  <pattern id="plan-metre" :width="100" :height="100" patternUnits="userSpaceOnUse">
                    <path d="M100 0 H0 V100" fill="none" stroke="var(--line)" :stroke-width="px(1)" />
                  </pattern>
                </defs>
                <rect :x="-editor.pad.value" :y="-editor.pad.value" :width="layout.floorPlan.width + editor.pad.value * 2" :height="layout.floorPlan.height + editor.pad.value * 2" fill="url(#plan-metre)" pointer-events="none" />
                <rect v-if="ghostRoom" v-bind="{ x: ghostRoom.x, y: ghostRoom.y, width: ghostRoom.w, height: ghostRoom.h }" fill="none" stroke="var(--line-strong)" :stroke-width="px(1.5)" :stroke-dasharray="`${px(6)} ${px(5)}`" pointer-events="none" />
              </template>
              <template #over>
                <g pointer-events="none">
                  <rect v-if="drag?.target" v-bind="{ x: drag.target.x, y: drag.target.y, width: drag.target.w, height: drag.target.h }" fill="none" stroke="var(--ballpoint)" :stroke-width="px(2)" :stroke-dasharray="`${px(7)} ${px(5)}`" />
                  <text v-if="spin" :x="spin.x" :y="spin.y + px(6)" text-anchor="middle" :font-size="px(18)" font-weight="600" fill="var(--ballpoint)" paint-order="stroke" stroke="var(--paper)" :stroke-width="px(5)" class="tabular-nums">{{ spinLabel }}</text>
                  <rect v-for="(b, i) in blockedShapes" :key="`b${i}`" v-bind="{ x: b.x, y: b.y, width: b.w, height: b.h }" fill="none" stroke="var(--marigold)" :stroke-width="px(4)" />
                  <rect v-if="ghostBed" v-bind="{ x: ghostBed.x, y: ghostBed.y, width: ghostBed.w, height: ghostBed.h }" fill="none" stroke="var(--line-strong)" :stroke-width="px(1.5)" :stroke-dasharray="`${px(5)} ${px(4)}`" />
                  <template v-for="(g, i) in drag?.guides ?? []" :key="`g${i}`">
                    <line v-if="g.axis === 'x'" :x1="g.at" :x2="g.at" :y1="g.from - (g.wall ? 0 : px(16))" :y2="g.to + (g.wall ? 0 : px(16))" stroke="var(--ballpoint)" :stroke-width="g.wall ? px(5) : px(1.5)" :stroke-dasharray="g.wall ? undefined : `${px(5)} ${px(4)}`" />
                    <line v-else :y1="g.at" :y2="g.at" :x1="g.from - (g.wall ? 0 : px(16))" :x2="g.to + (g.wall ? 0 : px(16))" stroke="var(--ballpoint)" :stroke-width="g.wall ? px(5) : px(1.5)" :stroke-dasharray="g.wall ? undefined : `${px(5)} ${px(4)}`" />
                  </template>
                  <template v-if="selected?.kind === 'room' && roomShape && !spin">
                    <rect :x="roomShape.x" :y="roomShape.y" :width="roomShape.w" :height="roomShape.h" fill="none" stroke="var(--ballpoint)" :stroke-width="px(2)" />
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
                  @pointerdown.stop="turningFrom = r.corner; editor.pressRotate(r.kind, r.id, $event)"
                />
                <rect
                  v-for="h in handles"
                  :key="h.label"
                  v-bind="{ x: h.x, y: h.y, width: h.w, height: h.h }"
                  fill="transparent"
                  :style="{ cursor: h.cursor }"
                  :data-plan-handle="h.edges.join('')"
                  :aria-label="`Потягніть ${h.label}, щоб змінити розмір палати`"
                  @pointerdown.stop="resizingWith = h.cursor; editor.pressWall(selRoomId!, h.edges, $event)"
                />
              </template>
            </WardPlanCanvas>
          </div>
        </section>

        <!-- The inspector: what is selected, and what is not on the plan yet. -->
        <aside class="flex min-w-0 flex-col rounded-2xl border border-line" aria-label="Властивості вибраного">
          <!-- A door or window -->
          <template v-if="selRoom && roomShape && selOpening">
            <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
              <button type="button" class="w-fit text-[15px] font-medium text-bp" @click="editor.select({ kind: 'room', id: selRoom.id })">{{ selRoom.name }}</button>
              <h2 class="text-xl leading-[26px] font-semibold">{{ openingName(selOpening.o.kind) }} на {{ WALL_ON[selOpening.o.edge] }} стіні</h2>
            </header>
            <div class="flex flex-col gap-4 px-5 py-4">
              <div class="flex flex-col gap-1.5">
                <span class="text-sm leading-[18px] font-medium" aria-hidden="true">Стіна</span>
                <UiSegmented v-model="openingWall" label="Стіна, на якій вони стоять" :options="WALLS" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <WardPlanNumberField :key="`o-off-${selOpening.index}-${selOpening.o.edge}`" :label="`Від кута, см`" :value="selOpening.o.offset" :help="CORNER_FROM[selOpening.o.edge]" :apply="(n) => editor.setOpening(selRoom!.id, selOpening!.index, { offset: n })" />
                <WardPlanNumberField :key="`o-w-${selOpening.index}`" label="Ширина, см" :value="selOpening.o.width" :apply="(n) => editor.setOpening(selRoom!.id, selOpening!.index, { width: n })" />
              </div>
              <div v-if="selOpening.o.kind === 'door'" class="flex flex-col gap-1.5">
                <span class="text-sm leading-[18px] font-medium" aria-hidden="true">Петлі</span>
                <UiSegmented v-model="hinge" label="З якого боку петлі дверей" :options="hingeOptions" />
              </div>
              <div class="flex flex-wrap gap-2 border-t border-line pt-4">
                <UiButton size="sm" class="h-11" @click="editor.select({ kind: 'room', id: selRoom.id })">До палати</UiButton>
                <UiButton size="sm" variant="quiet" class="h-11 text-danger hover:bg-danger-soft" @click="editor.removeOpening(selRoom.id, selOpening.index)">Прибрати {{ selOpening.o.kind === 'door' ? 'двері' : 'вікно' }}</UiButton>
              </div>
            </div>
          </template>

          <!-- A room -->
          <template v-else-if="selRoom && roomShape">
            <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
              <h2 class="truncate text-xl leading-[26px] font-semibold" :title="selRoom.name">{{ selRoom.name }}</h2>
              <p class="text-[15px] text-muted">{{ (roomShape.w / 100).toLocaleString('uk-UA') }} × {{ (roomShape.h / 100).toLocaleString('uk-UA') }} м, ліжок {{ (editor.bedsOf.value[selRoom.id] ?? []).length }}</p>
            </header>
            <div class="flex flex-col gap-5 px-5 py-4">
              <section class="flex flex-col gap-3" aria-label="Розмір">
                <h3 class="text-[15px] font-semibold">Розмір</h3>
                <div class="grid grid-cols-2 gap-3">
                  <WardPlanNumberField label="Ширина, см" :value="roomShape.w" :apply="(n) => editor.setRoomSize(selRoom!.id, 'w', n)" />
                  <WardPlanNumberField label="Глибина, см" :value="roomShape.h" :apply="(n) => editor.setRoomSize(selRoom!.id, 'h', n)" />
                </div>
                <div class="flex flex-wrap gap-2">
                  <UiButton size="sm" class="h-11" @click="editor.fitToBeds(selRoom.id)">Підігнати під ліжка</UiButton>
                  <UiButton size="sm" class="h-11" :aria-label="`Повернути ${selRoom.name} на 90 градусів`" @click="editor.turnWholeRoom(selRoom.id)"><RotateCw :size="18" :stroke-width="1.75" aria-hidden="true" />Повернути на 90°</UiButton>
                </div>
              </section>
              <section class="flex flex-col gap-3" aria-label="Ліжка">
                <h3 class="text-[15px] font-semibold">Ліжка</h3>
                <div class="flex flex-col gap-1.5">
                  <span class="text-sm leading-[18px] font-medium" aria-hidden="true">Головами до стіни</span>
                  <UiSegmented v-model="arrangeWall" label="До якої стіни ставити ліжка головами" :options="WALLS" />
                </div>
                <UiButton size="sm" class="h-11 self-start" @click="editor.arrange(selRoom.id, arrangeWall)">Розставити ліжка рядом</UiButton>
              </section>
              <section class="flex flex-col gap-2" aria-label="Двері та вікна">
                <h3 class="text-[15px] font-semibold">Двері та вікна</h3>
                <ul v-if="roomShape.openings.length" class="flex flex-col">
                  <li v-for="(o, i) in roomShape.openings" :key="i">
                    <button type="button" class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-lg px-2 text-left hover:bg-sheet" @click="editor.select({ kind: 'opening', id: selRoom.id, index: i })">
                      <span class="truncate font-medium">{{ openingName(o.kind) }}, {{ WALL_LABEL[o.edge].toLowerCase() }} стіна</span>
                      <span class="shrink-0 text-[13px] text-muted tabular-nums">{{ o.width }} см</span>
                    </button>
                  </li>
                </ul>
                <p v-else class="text-[15px] text-mari-ink">У палаті немає дверей.</p>
                <div class="flex flex-wrap gap-2">
                  <UiButton size="sm" variant="quiet" class="h-11" @click="editor.addOpening(selRoom.id, 'door')">Додати двері</UiButton>
                  <UiButton size="sm" variant="quiet" class="h-11" @click="editor.addOpening(selRoom.id, 'window')">Додати вікно</UiButton>
                </div>
              </section>
              <section class="flex flex-col gap-3 border-t border-line pt-4" aria-label="Місце на поверсі">
                <h3 class="text-[15px] font-semibold">Місце на поверсі</h3>
                <div class="grid grid-cols-2 gap-3">
                  <WardPlanNumberField label="Зліва, см" :value="roomShape.x" :apply="(n) => editor.setRoomPlace(selRoom!.id, 'x', n)" />
                  <WardPlanNumberField label="Згори, см" :value="roomShape.y" :apply="(n) => editor.setRoomPlace(selRoom!.id, 'y', n)" />
                </div>
                <UiButton size="sm" variant="quiet" class="h-11 self-start text-danger hover:bg-danger-soft" @click="editor.unplaceRoom(selRoom.id)">Прибрати палату з плану</UiButton>
              </section>
            </div>
          </template>

          <!-- A bed -->
          <template v-else-if="selBed">
            <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
              <button type="button" class="w-fit text-[15px] font-medium text-bp" @click="editor.select({ kind: 'room', id: selBed.room.id })">{{ selBed.room.name }}</button>
              <h2 class="text-xl leading-[26px] font-semibold">Ліжко {{ selBed.bed.number }}</h2>
              <p class="text-[15px] text-muted">{{ !selBed.bed.inUse ? BED_STATE_LABEL.closed : selBed.bed.occupied ? 'Зайняте' : 'Вільне' }}</p>
            </header>
            <div class="flex flex-col gap-5 px-5 py-4">
              <div class="flex flex-col gap-1.5">
                <span class="text-sm leading-[18px] font-medium" aria-hidden="true">Головою до стіни</span>
                <UiSegmented v-model="bedHead" label="До якої стіни головою стоїть ліжко" :options="WALLS" />
              </div>
              <UiButton size="sm" class="h-11 self-start" @click="editor.turn(selBed.bed.id)"><RotateCw :size="18" :stroke-width="1.75" aria-hidden="true" />Повернути на 90°</UiButton>
              <section class="flex flex-col gap-3" aria-label="Відстань від стін палати">
                <h3 class="text-[15px] font-semibold">Відстань від стін палати</h3>
                <div class="grid grid-cols-2 gap-3">
                  <WardPlanNumberField label="Від лівої, см" :value="selBed.place.x" :apply="(n) => editor.setBedPlace(selBed!.bed.id, 'x', n)" />
                  <WardPlanNumberField label="Від верхньої, см" :value="selBed.place.y" :apply="(n) => editor.setBedPlace(selBed!.bed.id, 'y', n)" />
                </div>
              </section>
              <UiButton size="sm" variant="quiet" class="h-11 self-start text-danger hover:bg-danger-soft" @click="editor.unplaceBed(selBed.bed.id)">Прибрати ліжко з плану</UiButton>
            </div>
          </template>

          <!-- Nothing selected -->
          <template v-else>
            <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
              <h2 class="text-xl leading-[26px] font-semibold">Поверх</h2>
              <p class="text-[15px] text-muted">Розмір поверху рахується сам за палатами: {{ floorSize }}.</p>
            </header>
            <div class="flex flex-col gap-3 px-5 py-4">
              <p class="text-[15px] leading-[22px]">Оберіть палату, ліжко, двері чи вікно на плані, щоб пересунути їх або змінити розмір.</p>
              <ul class="flex flex-col gap-1.5 text-[15px] leading-[22px] text-muted">
                <li>Палати прилипають до стін сусідніх і ніколи не накладаються.</li>
                <li>Ліжка лишаються у своїй палаті; палата росте, коли ліжкам тісно.</li>
                <li>На планшеті один палець тягне, два змінюють масштаб.</li>
              </ul>
            </div>
          </template>

          <section v-if="issues.warnings.length" class="flex flex-col gap-2 border-t border-line px-5 py-4" aria-label="Варто перевірити">
            <h3 class="text-[15px] font-semibold">Варто перевірити</h3>
            <p v-for="w in issues.warnings" :key="w.message" class="text-[15px] leading-[22px] text-mari-ink">{{ w.message }}</p>
          </section>
          <section v-if="editor.unplacedRooms.value.length || editor.unplacedBeds.value.length" class="flex flex-col gap-1 border-t border-line px-5 py-4" aria-label="Ще не на плані">
            <h3 class="mb-1 text-[15px] font-semibold">Ще не на плані</h3>
            <div v-for="r in editor.unplacedRooms.value" :key="r.id" class="flex min-h-11 items-center gap-2">
              <span class="min-w-0 flex-1 truncate" :title="r.name">{{ r.name }}</span>
              <UiButton size="sm" variant="quiet" class="h-11" :aria-label="`Поставити ${r.name} на план`" @click="editor.putRoom(r.id)">Поставити</UiButton>
            </div>
            <div v-for="x in editor.unplacedBeds.value" :key="x.bed.id" class="flex min-h-11 items-center gap-2">
              <span class="min-w-0 flex-1 truncate">{{ x.room.name }}, ліжко {{ x.bed.number }}</span>
              <UiButton size="sm" variant="quiet" class="h-11" :aria-label="`Поставити ${x.room.name}, ліжко ${x.bed.number} на план`" @click="editor.putBed(x.room.id, x.bed.id)">Поставити</UiButton>
            </div>
          </section>
        </aside>
      </div>
    </div>
  </AppPage>
</template>

<style scoped>
.plan-board.dragging, .plan-board.dragging :deep(*) { cursor: var(--drag-cursor) !important; }
</style>
