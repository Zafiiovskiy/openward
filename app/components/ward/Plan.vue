<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next'
import type { BoardBed, BoardRoom } from '#shared/types/board'
import type { FloorPlan } from '#shared/types/ward'
import type { PlanPart, PlanRoom } from './PlanCanvas.vue'

/**
 * The bed board's third view: the ward as drawn on its floor plan. Beds act exactly as in
 * the rooms view. The plan scrolls in its own box; − / + zoom, "Весь поверх" fits it.
 */
const { board, selectedBedId = null, matches } = defineProps<{ board: { ward: { floorPlan: FloorPlan | null }; rooms: BoardRoom[] }; selectedBedId?: string | null; matches: (bed: BoardBed) => boolean }>()
const emit = defineEmits<{ select: [bed: BoardBed, room: BoardRoom] }>()
const auth = useAuth()
const box = ref<HTMLElement>()
const scale = ref(0.3)

const floor = computed(() => board.ward.floorPlan)
function fit() {
  if (!floor.value || !box.value) return
  scale.value = Math.max(0.08, Math.min(1.2, (box.value.clientWidth - 2) / (floor.value.width + 80)))
}
onMounted(fit)
const zoom = (by: number) => { scale.value = Math.max(0.08, Math.min(2, scale.value * by)) }

const rooms = computed<PlanRoom[]>(() => board.rooms.map((room) => ({
  id: room.id, name: room.name, caption: `${room.taken} з ${room.open}`, shape: room.shape,
  beds: room.beds.map((bed) => {
    const note = bed.status && !bed.status.initial ? bed.status : null
    return {
      id: bed.id, number: bed.number, state: bed.state, place: bed.place,
      label: bed.patient && matches(bed) ? bed.patient.shortName : bed.state === 'free' ? 'Вільне' : bed.state === 'closed' ? 'Закрите' : undefined,
      note: note?.label, noteClass: note ? TONE_TEXT[note.tone] : undefined,
      aria: `${room.name}, ліжко ${bed.number}, ${bed.patient ? `${bed.patient.shortName}, історія ${bed.patient.historyNo}` : BED_STATE_LABEL[bed.state]}${note ? `, ${note.label.toLowerCase()}` : ''}`,
      disabled: bed.state === 'closed' && !auth.can('patients.move'),
    }
  }),
})))
const unplaced = computed(() => board.rooms.filter((r) => !r.shape || r.beds.some((b) => !b.place)))
function activate(part: PlanPart, id: string) {
  if (part !== 'bed') return
  const room = board.rooms.find((r) => r.beds.some((b) => b.id === id))
  const bed = room?.beds.find((b) => b.id === id)
  if (room && bed) emit('select', bed, room)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="floor">
      <div class="flex flex-wrap items-center gap-2">
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Зменшити" @click="zoom(1 / 1.25)"><Minus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Збільшити" @click="zoom(1.25)"><Plus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" variant="quiet" class="h-11" @click="fit">Весь поверх</UiButton>
      </div>
      <div ref="box" class="max-h-[72vh] overflow-auto rounded-xl border border-line bg-sheet p-2">
        <WardPlanCanvas :floor="floor" :rooms="rooms" :selected-id="selectedBedId" :scale="scale" @activate="activate" />
      </div>
    </template>
    <UiEmptyState v-else title="План поверху ще не намальовано" :text="auth.can('settings.manage') ? 'Розставте палати й ліжка в Налаштуваннях › План поверху.' : 'Попросіть адміністратора розставити палати в налаштуваннях.'" />
    <p v-if="floor && unplaced.length" class="text-[15px] text-muted">
      Ще не на плані: {{ unplaced.map((r) => r.name).join(', ') }}.
      <NuxtLink v-if="auth.can('settings.manage')" to="/settings/floor-plan" class="font-medium text-bp">Розставити</NuxtLink>
    </p>
  </div>
</template>
