<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next'
import type { BoardBed, BoardRoom } from '#shared/types/board'
import type { FloorPlan } from '#shared/types/ward'
import type { PlanPart, PlanRoom } from './PlanCanvas.vue'
import { bedAriaLabel } from '~/utils/beds'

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
  id: room.id, name: room.name, caption: room.beds.length ? t('plan.view.taken', { taken: room.taken, open: room.open }) : undefined, shape: room.shape,
  beds: room.beds.map((bed) => {
    const note = bed.status && !bed.status.initial ? bed.status : null
    return {
      id: bed.id, number: bed.number, state: bed.state, place: bed.place,
      label: bed.patient && matches(bed) ? bed.patient.shortName : bed.state === 'free' ? t('plan.view.free') : bed.state === 'closed' ? t('plan.view.closed') : undefined,
      note: note?.label, noteClass: note ? TONE_TEXT[note.tone] : undefined,
      aria: bedAriaLabel(room.name, bed),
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
        <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('plan.view.zoomOut')" @click="zoom(1 / 1.25)"><Minus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('plan.view.zoomIn')" @click="zoom(1.25)"><Plus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        <UiButton size="sm" variant="quiet" class="h-11" @click="fit">{{ t('plan.view.fit') }}</UiButton>
      </div>
      <div ref="box" class="max-h-[72vh] overflow-auto rounded-xl border border-line bg-sheet p-2">
        <WardPlanCanvas :floor="floor" :rooms="rooms" :selected-id="selectedBedId" :scale="scale" @activate="activate" />
      </div>
    </template>
    <UiEmptyState v-else :title="t('plan.view.emptyTitle')" :text="auth.can('settings.manage') ? t('plan.view.emptyAdmin') : t('plan.view.emptyOthers')" />
    <p v-if="floor && unplaced.length" class="text-[15px] text-muted">
      {{ t('plan.view.unplaced', { rooms: unplaced.map((r) => r.name).join(', ') }) }}
      <NuxtLink v-if="auth.can('settings.manage')" to="/settings/floor-plan" class="font-medium text-bp">{{ t('plan.view.place') }}</NuxtLink>
    </p>
  </div>
</template>
