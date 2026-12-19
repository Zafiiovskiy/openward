<script setup lang="ts">
import { Minus, Plus, Redo2, RotateCw, Undo2, X } from 'lucide-vue-next'
import { GRID, type BedPlace, type Edge, type FloorPlan, type LayoutWarning, type Opening, type RoomShape, type Rotation, type WardSetup } from '#shared/types/ward'
import { bedSlots } from '#shared/utils/layout'
import type { PlanRoom } from '~/components/ward/PlanCanvas.vue'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'План поверху' })

/**
 * Settings › План поверху: place the ward's rooms and beds. Drag on a 10 cm grid, or type
 * exact sizes on the right; doors and windows go on walls. Nothing is saved until "Зберегти";
 * the server refuses a bed through a wall and warns about overlaps.
 */
const toast = useToast()
const { confirm } = useConfirm()
const { data: ward, refresh } = await useFetch<WardSetup>('/api/ward')

interface Layout { floorPlan: FloorPlan; rooms: Record<string, RoomShape | null>; beds: Record<string, BedPlace | null> }
const fromWard = (w: WardSetup): Layout => ({
  floorPlan: w.floorPlan ?? { width: 3000, height: 1500 },
  rooms: Object.fromEntries(w.rooms.filter((r) => !r.archived).map((r) => [r.id, r.shape])),
  beds: Object.fromEntries(w.rooms.filter((r) => !r.archived).flatMap((r) => r.beds.filter((b) => !b.archived).map((b) => [b.id, b.place]))),
})
const layout = ref<Layout>(fromWard(ward.value!))
const savedJson = ref(JSON.stringify(layout.value))
const dirty = computed(() => JSON.stringify(layout.value) !== savedJson.value)
const past = ref<string[]>([])
const future = ref<string[]>([])
const snapshot = () => JSON.stringify(layout.value)
function remember(before = snapshot()) { past.value = [...past.value.slice(-49), before]; future.value = [] }
function undo() { const prev = past.value.pop(); if (!prev) return; future.value.push(snapshot()); layout.value = JSON.parse(prev) as Layout }
function redo() { const next = future.value.pop(); if (!next) return; past.value.push(snapshot()); layout.value = JSON.parse(next) as Layout }

const problem = ref('')
const warnings = ref<LayoutWarning[]>([])
const selected = ref<{ kind: 'room' | 'bed'; id: string } | null>(null)
const scale = ref(0.3)
const box = ref<HTMLElement>()
const canvas = ref<{ svg?: SVGSVGElement }>()
const fit = () => { if (box.value) scale.value = Math.max(0.08, Math.min(1.2, (box.value.clientWidth - 2) / (layout.value.floorPlan.width + 80))) }
onMounted(fit)

const rooms = computed(() => (ward.value?.rooms ?? []).filter((r) => !r.archived))
const roomOfBed = (bedId: string) => rooms.value.find((r) => r.beds.some((b) => b.id === bedId))
const planRooms = computed<PlanRoom[]>(() => rooms.value.map((r) => ({
  id: r.id, name: r.name, shape: layout.value.rooms[r.id] ?? null,
  beds: r.beds.filter((b) => !b.archived).map((b) => ({
    id: b.id, number: b.number, state: !b.inUse ? 'closed' : b.occupied ? 'occupied' : 'free', place: layout.value.beds[b.id] ?? null,
    aria: `${r.name}, ліжко ${b.number}. Перетягніть, щоб пересунути; R повертає`,
  })),
})))
const snap = (n: number) => Math.round(n / GRID) * GRID

/* ---- dragging ---- */
function toCm(e: PointerEvent) {
  const svg = canvas.value?.svg
  const m = svg?.getScreenCTM()
  if (!svg || !m) return { x: 0, y: 0 }
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
  return { x: p.x, y: p.y }
}
function press(kind: 'room' | 'bed', id: string, e: PointerEvent) {
  selected.value = { kind, id }
  const start = toCm(e)
  const before = snapshot()
  const origin = kind === 'room' ? { ...layout.value.rooms[id]! } : { ...layout.value.beds[id]! }
  let moved = false
  const move = (ev: PointerEvent) => {
    const p = toCm(ev)
    const dx = snap(p.x - start.x)
    const dy = snap(p.y - start.y)
    if (!dx && !dy && !moved) return
    moved = true
    if (kind === 'room') {
      const r = layout.value.rooms[id]!
      r.x = Math.max(0, origin.x + dx)
      r.y = Math.max(0, origin.y + dy)
    } else {
      const b = layout.value.beds[id]!
      b.x = Math.max(0, origin.x + dx)
      b.y = Math.max(0, origin.y + dy)
    }
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (moved) remember(before)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}
function onKey(e: KeyboardEvent) {
  const s = selected.value
  if (!s) return
  const step = e.shiftKey ? 50 : GRID
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] as [number, number] | undefined
  const target = s.kind === 'room' ? layout.value.rooms[s.id] : layout.value.beds[s.id]
  if (!target) return
  if (d) { e.preventDefault(); remember(); target.x = Math.max(0, target.x + d[0]); target.y = Math.max(0, target.y + d[1]) }
  if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && s.kind === 'bed') { e.preventDefault(); rotate(s.id) }
}
function rotate(bedId: string) {
  const b = layout.value.beds[bedId]
  if (!b) return
  remember()
  b.rotation = ((b.rotation + 90) % 360) as Rotation
}

/* ---- the panel ---- */
const selRoom = computed(() => (selected.value?.kind === 'room' ? rooms.value.find((r) => r.id === selected.value!.id) : undefined))
const selBed = computed(() => (selected.value?.kind === 'bed' ? { room: roomOfBed(selected.value.id)!, bed: roomOfBed(selected.value.id)!.beds.find((b) => b.id === selected.value!.id)! } : undefined))
const roomShape = computed(() => (selRoom.value ? layout.value.rooms[selRoom.value.id] ?? null : null))
const bedPlace = computed(() => (selBed.value ? layout.value.beds[selBed.value.bed.id] ?? null : null))

/** A number input bound to a field of the layout, remembered for undo. */
function num(get: () => number | undefined, set: (n: number) => void) {
  return computed({
    get: () => String(get() ?? ''),
    set: (s: string) => { const n = Number(s.replace(',', '.')); if (Number.isFinite(n)) { remember(); set(Math.round(n)) } },
  })
}
const floorW = num(() => layout.value.floorPlan.width, (n) => { layout.value.floorPlan.width = n })
const floorH = num(() => layout.value.floorPlan.height, (n) => { layout.value.floorPlan.height = n })
const roomX = num(() => roomShape.value?.x, (n) => { roomShape.value!.x = n })
const roomY = num(() => roomShape.value?.y, (n) => { roomShape.value!.y = n })
const roomW = num(() => roomShape.value?.w, (n) => { roomShape.value!.w = n })
const roomH = num(() => roomShape.value?.h, (n) => { roomShape.value!.h = n })
const bedX = num(() => bedPlace.value?.x, (n) => { bedPlace.value!.x = n })
const bedY = num(() => bedPlace.value?.y, (n) => { bedPlace.value!.y = n })

const WALLS: { value: Edge; label: string }[] = [{ value: 'n', label: 'Верхня' }, { value: 'e', label: 'Права' }, { value: 's', label: 'Нижня' }, { value: 'w', label: 'Ліва' }]
const openingModels = computed(() => (roomShape.value?.openings ?? []).map((o, i) => ({
  i, o,
  kind: computed({ get: () => o.kind as string, set: (k: string) => { remember(); o.kind = k as Opening['kind'] } }),
  edge: computed({ get: () => o.edge as string, set: (e: string) => { remember(); o.edge = e as Edge } }),
  offset: num(() => o.offset, (n) => { o.offset = n }),
  width: num(() => o.width, (n) => { o.width = n }),
})))
function addOpening(kind: Opening['kind']) { if (!roomShape.value) return; remember(); roomShape.value.openings.push({ kind, edge: 'n', offset: 40, width: kind === 'door' ? 90 : 120 }) }
function removeOpening(i: number) { if (!roomShape.value) return; remember(); roomShape.value.openings.splice(i, 1) }

/** Put a room that isn't on the plan yet below everything else. */
function placeRoom(roomId: string) {
  const room = rooms.value.find((r) => r.id === roomId)!
  remember()
  const bottom = Math.max(0, ...Object.values(layout.value.rooms).filter(Boolean).map((s) => s!.y + s!.h))
  const w = Math.max(300, 60 + room.beds.length * 150)
  const shape: RoomShape = { x: 0, y: bottom + (bottom ? 60 : 0), w, h: 500, openings: [{ kind: 'door', edge: 'n', offset: w - 130, width: 90 }] }
  layout.value.rooms[roomId] = shape
  layout.value.floorPlan.height = Math.max(layout.value.floorPlan.height, shape.y + shape.h)
  layout.value.floorPlan.width = Math.max(layout.value.floorPlan.width, shape.w)
  placeBeds(roomId, false)
  selected.value = { kind: 'room', id: roomId }
}
/** Line the room's beds up along its top wall. */
function placeBeds(roomId: string, rememberIt = true) {
  const room = rooms.value.find((r) => r.id === roomId)!
  const shape = layout.value.rooms[roomId]
  if (!shape) return
  if (rememberIt) remember()
  const beds = room.beds.filter((b) => !b.archived)
  bedSlots(shape, beds.length, true).forEach((slot, i) => { layout.value.beds[beds[i]!.id] = slot })
}
function unplaceBed(bedId: string) { remember(); layout.value.beds[bedId] = null; selected.value = null }
const unplacedRooms = computed(() => rooms.value.filter((r) => !layout.value.rooms[r.id]))
const unplacedBeds = computed(() => rooms.value.filter((r) => layout.value.rooms[r.id]).flatMap((r) => r.beds.filter((b) => !b.archived && !layout.value.beds[b.id]).map((b) => ({ room: r, bed: b }))))

async function suggest() {
  if (!(await confirm({ title: 'Розставити автоматично?', text: 'Усі палати стануть уздовж коридору, ліжка — уздовж стін. Поточне розташування можна повернути кнопкою «Скасувати дію».', confirmLabel: 'Розставити' }))) return
  const s = await $fetch<{ floorPlan: FloorPlan; rooms: { id: string; shape: RoomShape }[]; beds: { id: string; place: BedPlace }[] }>('/api/ward/layout-suggestion')
  remember()
  layout.value = { floorPlan: s.floorPlan, rooms: Object.fromEntries(s.rooms.map((r) => [r.id, r.shape])), beds: Object.fromEntries(s.beds.map((b) => [b.id, b.place])) }
  nextTick(fit)
}
async function discard() {
  if (!(await confirm({ title: 'Скасувати зміни?', text: 'План повернеться до останнього збереженого.', confirmLabel: 'Скасувати зміни', cancelLabel: 'Залишити', danger: true }))) return
  layout.value = JSON.parse(savedJson.value) as Layout
  past.value = []
  future.value = []
}
const saving = ref(false)
async function save() {
  problem.value = ''
  warnings.value = []
  saving.value = true
  try {
    const body = {
      floorPlan: layout.value.floorPlan,
      rooms: Object.entries(layout.value.rooms).map(([id, shape]) => ({ id, shape })),
      beds: Object.entries(layout.value.beds).map(([id, place]) => ({ id, place })),
    }
    const result = await $fetch<{ message: string; warnings: LayoutWarning[] }>('/api/ward/layout', { method: 'PUT', body })
    toast.success(result.message)
    warnings.value = result.warnings
    savedJson.value = snapshot()
    await refresh()
  } catch (error) {
    const items = apiErrors(error)
    problem.value = items.map((e) => e.message).join(' ') || GENERIC_ERROR
    const first = items.find((e) => e.field?.startsWith('beds.') || e.field?.startsWith('rooms.'))?.field
    if (first) selected.value = { kind: first.startsWith('beds.') ? 'bed' : 'room', id: first.split('.')[1]! }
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
    <template #actions>
      <div class="flex flex-wrap gap-2">
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Скасувати дію" :disabled="!past.length" @click="undo"><Undo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Повторити дію" :disabled="!future.length" @click="redo"><Redo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" class="h-11" @click="suggest">Розставити автоматично</UiButton>
        <UiButton v-if="dirty" size="sm" class="h-11" @click="discard">Скасувати зміни</UiButton>
        <UiButton variant="primary" size="sm" class="h-11" :disabled="saving || !dirty" @click="save">Зберегти</UiButton>
      </div>
    </template>

    <div class="flex flex-col gap-4">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiAlert v-if="warnings.length" tone="info">Збережено. Перевірте: {{ warnings.map((w) => w.message).join(' ') }}</UiAlert>
      <div class="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div class="flex min-w-0 flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Зменшити" @click="scale = Math.max(0.08, scale / 1.25)"><Minus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
            <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Збільшити" @click="scale = Math.min(2, scale * 1.25)"><Plus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
            <UiButton size="sm" variant="quiet" class="h-11" @click="fit">Весь поверх</UiButton>
            <span class="text-[13px] text-muted">Перетягуйте палати й ліжка; стрілки зсувають на 10 см (Shift — на 50), R повертає ліжко.</span>
          </div>
          <div ref="box" class="max-h-[70vh] overflow-auto rounded-xl border border-line bg-sheet p-2" @keydown="onKey">
            <WardPlanCanvas
              ref="canvas"
              :floor="layout.floorPlan"
              :rooms="planRooms"
              :selected-id="selected?.id"
              :scale="scale"
              editable
              @press="press"
              @activate="(kind, id) => (selected = { kind, id })"
            />
          </div>
        </div>

        <aside class="flex min-w-0 flex-col gap-4 rounded-2xl border border-line px-5 py-4" aria-label="Властивості">
          <template v-if="selRoom && roomShape">
            <h2 class="text-lg font-semibold">{{ selRoom.name }}</h2>
            <div class="grid grid-cols-2 gap-3">
              <UiField v-slot="f" label="Зліва, см"><UiInput :id="f.id" v-model="roomX" inputmode="numeric" /></UiField>
              <UiField v-slot="f" label="Згори, см"><UiInput :id="f.id" v-model="roomY" inputmode="numeric" /></UiField>
              <UiField v-slot="f" label="Ширина, см"><UiInput :id="f.id" v-model="roomW" inputmode="numeric" /></UiField>
              <UiField v-slot="f" label="Глибина, см"><UiInput :id="f.id" v-model="roomH" inputmode="numeric" /></UiField>
            </div>
            <section class="flex flex-col gap-2" aria-label="Двері та вікна">
              <h3 class="text-sm font-medium">Двері та вікна</h3>
              <div v-for="m in openingModels" :key="m.i" class="grid grid-cols-[1fr_1fr_44px] items-end gap-2 rounded-xl bg-sheet p-2">
                <UiSelect v-model="m.kind.value" size="sm" :options="[{ value: 'door', label: 'Двері' }, { value: 'window', label: 'Вікно' }]" :aria-label="`Що: ${m.i + 1}`" />
                <UiSelect v-model="m.edge.value" size="sm" :options="WALLS" :aria-label="`Стіна: ${m.i + 1}`" />
                <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:text-danger" :aria-label="`Прибрати ${m.o.kind === 'door' ? 'двері' : 'вікно'} ${m.i + 1}`" @click="removeOpening(m.i)"><X :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
                <UiField v-slot="f" label="Від кута, см"><UiInput :id="f.id" v-model="m.offset.value" inputmode="numeric" /></UiField>
                <UiField v-slot="f" label="Ширина, см"><UiInput :id="f.id" v-model="m.width.value" inputmode="numeric" /></UiField>
              </div>
              <div class="flex flex-wrap gap-2">
                <UiButton size="sm" variant="quiet" class="h-10" @click="addOpening('door')">Додати двері</UiButton>
                <UiButton size="sm" variant="quiet" class="h-10" @click="addOpening('window')">Додати вікно</UiButton>
              </div>
            </section>
            <UiButton size="sm" class="h-11" @click="placeBeds(selRoom.id)">Вирівняти ліжка вздовж верхньої стіни</UiButton>
          </template>
          <template v-else-if="selBed && bedPlace">
            <h2 class="text-lg font-semibold">{{ selBed.room.name }}, ліжко {{ selBed.bed.number }}</h2>
            <div class="grid grid-cols-2 gap-3">
              <UiField v-slot="f" label="Від лівої стіни, см"><UiInput :id="f.id" v-model="bedX" inputmode="numeric" /></UiField>
              <UiField v-slot="f" label="Від верхньої стіни, см"><UiInput :id="f.id" v-model="bedY" inputmode="numeric" /></UiField>
            </div>
            <div class="flex flex-wrap gap-2">
              <UiButton size="sm" class="h-11" @click="rotate(selBed.bed.id)"><RotateCw :size="18" :stroke-width="1.75" aria-hidden="true" />Повернути на 90°</UiButton>
              <UiButton size="sm" variant="quiet" class="h-11" @click="unplaceBed(selBed.bed.id)">Прибрати з плану</UiButton>
            </div>
          </template>
          <template v-else>
            <h2 class="text-lg font-semibold">Поверх</h2>
            <p class="text-[15px] text-muted">Оберіть палату чи ліжко на плані, щоб змінити розміри, двері й вікна.</p>
            <div class="grid grid-cols-2 gap-3">
              <UiField v-slot="f" label="Ширина, см"><UiInput :id="f.id" v-model="floorW" inputmode="numeric" /></UiField>
              <UiField v-slot="f" label="Глибина, см"><UiInput :id="f.id" v-model="floorH" inputmode="numeric" /></UiField>
            </div>
          </template>

          <section v-if="unplacedRooms.length || unplacedBeds.length" class="flex flex-col gap-2 border-t border-line pt-3" aria-label="Ще не на плані">
            <h3 class="text-sm font-medium">Ще не на плані</h3>
            <div v-for="r in unplacedRooms" :key="r.id" class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate">{{ r.name }}</span>
              <UiButton size="sm" variant="quiet" class="h-10" @click="placeRoom(r.id)">Поставити</UiButton>
            </div>
            <div v-for="x in unplacedBeds" :key="x.bed.id" class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate">{{ x.room.name }}, ліжко {{ x.bed.number }}</span>
              <UiButton size="sm" variant="quiet" class="h-10" @click="placeBeds(x.room.id)">Поставити</UiButton>
            </div>
          </section>
        </aside>
      </div>
    </div>
  </AppPage>
</template>
