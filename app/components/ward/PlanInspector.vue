<script setup lang="ts">
import { RotateCw } from 'lucide-vue-next'
import type { Edge } from '#shared/types/ward'
import { bedLabel } from '#shared/utils/beds'
import { sizeText } from '#shared/utils/plan'
import { BED_STATE_LABEL } from '~/utils/beds'
import { WALL_LABEL } from '~/composables/usePlanEditor'
import { usePlanSelection, type PlanEditor } from '~/composables/usePlanSelection'

/**
 * The plan editor's side panel: what is selected (a door or window, a room, a bed, or the floor
 * when nothing is), the plan's warnings, and what is not on the plan yet. Every change goes
 * through the editor, so it can be undone.
 */
const { editor } = defineProps<{ editor: PlanEditor }>()
const { room, shape, bed, opening, roomId } = usePlanSelection(editor)
const { layout, issues } = editor

const floorSize = computed(() => sizeText(layout.value.floorPlan.width, layout.value.floorPlan.height))
const WALLS = computed(() => (['n', 'e', 's', 'w'] as const).map((value) => ({ value, label: t(WALL_LABEL[value]) })))
const cornerFrom = (edge: Edge) => t(edge === 'n' || edge === 's' ? 'plan.editor.opening.fromLeft' : 'plan.editor.opening.fromTop')
const openingName = (kind: 'door' | 'window') => t(kind === 'door' ? 'plan.openings.door' : 'plan.openings.window')
const openingWall = computed({
  get: () => opening.value?.o.edge ?? 'n',
  set: (edge: Edge) => { if (roomId.value && opening.value) editor.setOpening(roomId.value, opening.value.index, { edge }) },
})
/** Which side the door's hinges are on, in words for its wall. */
const hingeOptions = computed(() => {
  const e = opening.value?.o.edge
  return e === 'n' || e === 's' ? [{ value: 'start', label: t('plan.editor.opening.left') }, { value: 'end', label: t('plan.editor.opening.right') }] : [{ value: 'start', label: t('plan.editor.opening.top') }, { value: 'end', label: t('plan.editor.opening.bottom') }]
})
const hinge = computed({
  get: () => { const o = opening.value?.o; return o && ((o.edge === 'n' || o.edge === 'e') !== Boolean(o.flip)) ? 'start' : 'end' },
  set: (side: string) => {
    const o = opening.value?.o
    if (!o || !roomId.value) return
    const naturalStart = o.edge === 'n' || o.edge === 'e'
    editor.setOpening(roomId.value, opening.value!.index, { flip: (side === 'start') !== naturalStart })
  },
})
const bedHead = computed({
  get: () => (bed.value ? editor.headOf(bed.value.place.rotation) : 'n'),
  set: (edge: Edge) => { if (bed.value) editor.turn(bed.value.bed.id, edge) },
})
const arrangeWall = ref<Edge>('n')
watch(roomId, (id) => {
  const first = id ? (editor.bedsOf.value[id] ?? []).map((b) => layout.value.beds[b]).find(Boolean) : null
  arrangeWall.value = first ? editor.headOf(first.rotation) : 'n'
})
</script>

<template>
  <aside class="flex min-w-0 flex-col rounded-2xl border border-line" :aria-label="t('plan.editor.inspector')">
    <!-- A door or window -->
    <template v-if="room && shape && opening">
      <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
        <button type="button" class="w-fit text-[15px] font-medium text-bp" @click="editor.select({ kind: 'room', id: room.id })">{{ room.name }}</button>
        <h2 class="text-xl leading-[26px] font-semibold">{{ t('plan.editor.opening.title', { opening: openingName(opening.o.kind), wall: t(`plan.walls.on.${opening.o.edge}`) }) }}</h2>
      </header>
      <div class="flex flex-col gap-4 px-5 py-4">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm leading-[18px] font-medium" aria-hidden="true">{{ t('plan.editor.opening.wall') }}</span>
          <UiSegmented v-model="openingWall" :label="t('plan.editor.opening.wallLabel')" :options="WALLS" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <WardPlanNumberField :key="`o-off-${opening.index}-${opening.o.edge}`" :label="t('plan.editor.opening.fromCorner')" :value="opening.o.offset" :help="cornerFrom(opening.o.edge)" :apply="(n) => editor.setOpening(room!.id, opening!.index, { offset: n })" />
          <WardPlanNumberField :key="`o-w-${opening.index}`" :label="t('plan.editor.opening.width')" :value="opening.o.width" :apply="(n) => editor.setOpening(room!.id, opening!.index, { width: n })" />
        </div>
        <div v-if="opening.o.kind === 'door'" class="flex flex-col gap-1.5">
          <span class="text-sm leading-[18px] font-medium" aria-hidden="true">{{ t('plan.editor.opening.hinges') }}</span>
          <UiSegmented v-model="hinge" :label="t('plan.editor.opening.hingesLabel')" :options="hingeOptions" />
        </div>
        <div class="flex flex-wrap gap-2 border-t border-line pt-4">
          <UiButton size="sm" class="h-11" @click="editor.select({ kind: 'room', id: room.id })">{{ t('plan.editor.opening.toRoom') }}</UiButton>
          <UiButton size="sm" variant="quiet" class="h-11 text-danger hover:bg-danger-soft" @click="editor.removeOpening(room.id, opening.index)">{{ t(opening.o.kind === 'door' ? 'plan.editor.opening.removeDoor' : 'plan.editor.opening.removeWindow') }}</UiButton>
        </div>
      </div>
    </template>

    <!-- A room -->
    <template v-else-if="room && shape">
      <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
        <h2 class="truncate text-xl leading-[26px] font-semibold" :title="room.name">{{ room.name }}</h2>
        <p class="text-[15px] text-muted">{{ t('plan.editor.room.summary', { size: sizeText(shape.w, shape.h), beds: t('plan.bedCount', { count: (editor.bedsOf.value[room.id] ?? []).length }) }) }}</p>
      </header>
      <div class="flex flex-col gap-5 px-5 py-4">
        <section class="flex flex-col gap-3" :aria-label="t('plan.editor.room.size')">
          <h3 class="text-[15px] font-semibold">{{ t('plan.editor.room.size') }}</h3>
          <div class="grid grid-cols-2 gap-3">
            <WardPlanNumberField :label="t('plan.editor.room.width')" :value="shape.w" :apply="(n) => editor.setRoomSize(room!.id, 'w', n)" />
            <WardPlanNumberField :label="t('plan.editor.room.depth')" :value="shape.h" :apply="(n) => editor.setRoomSize(room!.id, 'h', n)" />
          </div>
          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" class="h-11" @click="editor.fitToBeds(room.id)">{{ t('plan.editor.room.fitToBeds') }}</UiButton>
            <UiButton size="sm" class="h-11" :aria-label="t('plan.editor.room.rotateLabel', { room: room.name })" @click="editor.turnWholeRoom(room.id)"><RotateCw :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('plan.editor.room.rotate') }}</UiButton>
          </div>
        </section>
        <section class="flex flex-col gap-3" :aria-label="t('plan.editor.room.beds')">
          <h3 class="text-[15px] font-semibold">{{ t('plan.editor.room.beds') }}</h3>
          <div class="flex flex-col gap-1.5">
            <span class="text-sm leading-[18px] font-medium" aria-hidden="true">{{ t('plan.editor.room.headsTo') }}</span>
            <UiSegmented v-model="arrangeWall" :label="t('plan.editor.room.headsToLabel')" :options="WALLS" />
          </div>
          <UiButton size="sm" class="h-11 self-start" @click="editor.arrange(room.id, arrangeWall)">{{ t('plan.editor.room.lineUp') }}</UiButton>
        </section>
        <section class="flex flex-col gap-2" :aria-label="t('plan.editor.room.openings')">
          <h3 class="text-[15px] font-semibold">{{ t('plan.editor.room.openings') }}</h3>
          <ul v-if="shape.openings.length" class="flex flex-col">
            <li v-for="(o, i) in shape.openings" :key="i">
              <button type="button" class="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-lg px-2 text-left hover:bg-sheet" @click="editor.select({ kind: 'opening', id: room.id, index: i })">
                <span class="truncate font-medium">{{ t('plan.editor.room.openingOnWall', { opening: openingName(o.kind), wall: t(`plan.walls.name.${o.edge}`) }) }}</span>
                <span class="shrink-0 text-[13px] text-muted tabular-nums">{{ t('plan.units.cm', { value: o.width }) }}</span>
              </button>
            </li>
          </ul>
          <p v-else class="text-[15px] text-mari-ink">{{ t('plan.editor.room.noDoor') }}</p>
          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" variant="quiet" class="h-11" @click="editor.addOpening(room.id, 'door')">{{ t('plan.editor.room.addDoor') }}</UiButton>
            <UiButton size="sm" variant="quiet" class="h-11" @click="editor.addOpening(room.id, 'window')">{{ t('plan.editor.room.addWindow') }}</UiButton>
          </div>
        </section>
        <section class="flex flex-col gap-3 border-t border-line pt-4" :aria-label="t('plan.editor.room.place')">
          <h3 class="text-[15px] font-semibold">{{ t('plan.editor.room.place') }}</h3>
          <div class="grid grid-cols-2 gap-3">
            <WardPlanNumberField :label="t('plan.editor.room.fromLeft')" :value="shape.x" :apply="(n) => editor.setRoomPlace(room!.id, 'x', n)" />
            <WardPlanNumberField :label="t('plan.editor.room.fromTop')" :value="shape.y" :apply="(n) => editor.setRoomPlace(room!.id, 'y', n)" />
          </div>
          <UiButton size="sm" variant="quiet" class="h-11 self-start text-danger hover:bg-danger-soft" @click="editor.unplaceRoom(room.id)">{{ t('plan.editor.room.unplace') }}</UiButton>
        </section>
      </div>
    </template>

    <!-- A bed -->
    <template v-else-if="bed">
      <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
        <button type="button" class="w-fit text-[15px] font-medium text-bp" @click="editor.select({ kind: 'room', id: bed.room.id })">{{ bed.room.name }}</button>
        <h2 class="text-xl leading-[26px] font-semibold">{{ t('plan.editor.bedPanel.title', { number: bed.bed.number }) }}</h2>
        <p class="text-[15px] text-muted">{{ !bed.bed.inUse ? BED_STATE_LABEL.closed : t(bed.bed.occupied ? 'plan.editor.bedPanel.occupied' : 'plan.editor.bedPanel.free') }}</p>
      </header>
      <div class="flex flex-col gap-5 px-5 py-4">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm leading-[18px] font-medium" aria-hidden="true">{{ t('plan.editor.bedPanel.headTo') }}</span>
          <UiSegmented v-model="bedHead" :label="t('plan.editor.bedPanel.headToLabel')" :options="WALLS" />
        </div>
        <UiButton size="sm" class="h-11 self-start" @click="editor.turn(bed.bed.id)"><RotateCw :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('plan.editor.bedPanel.rotate') }}</UiButton>
        <section class="flex flex-col gap-3" :aria-label="t('plan.editor.bedPanel.distance')">
          <h3 class="text-[15px] font-semibold">{{ t('plan.editor.bedPanel.distance') }}</h3>
          <div class="grid grid-cols-2 gap-3">
            <WardPlanNumberField :label="t('plan.editor.bedPanel.fromLeft')" :value="bed.place.x" :apply="(n) => editor.setBedPlace(bed!.bed.id, 'x', n)" />
            <WardPlanNumberField :label="t('plan.editor.bedPanel.fromTop')" :value="bed.place.y" :apply="(n) => editor.setBedPlace(bed!.bed.id, 'y', n)" />
          </div>
        </section>
        <UiButton size="sm" variant="quiet" class="h-11 self-start text-danger hover:bg-danger-soft" @click="editor.unplaceBed(bed.bed.id)">{{ t('plan.editor.bedPanel.unplace') }}</UiButton>
      </div>
    </template>

    <!-- Nothing selected -->
    <template v-else>
      <header class="flex flex-col gap-1 border-b border-line px-5 py-4">
        <h2 class="text-xl leading-[26px] font-semibold">{{ t('plan.editor.floor.title') }}</h2>
        <p class="text-[15px] text-muted">{{ t('plan.editor.floor.size', { size: floorSize }) }}</p>
      </header>
      <div class="flex flex-col gap-3 px-5 py-4">
        <p class="text-[15px] leading-[22px]">{{ t('plan.editor.floor.intro') }}</p>
        <ul class="flex flex-col gap-1.5 text-[15px] leading-[22px] text-muted">
          <li>{{ t('plan.editor.floor.tipRooms') }}</li>
          <li>{{ t('plan.editor.floor.tipBeds') }}</li>
          <li>{{ t('plan.editor.floor.tipTouch') }}</li>
        </ul>
      </div>
    </template>

    <section v-if="issues.warnings.length" class="flex flex-col gap-2 border-t border-line px-5 py-4" :aria-label="t('plan.editor.warnings')">
      <h3 class="text-[15px] font-semibold">{{ t('plan.editor.warnings') }}</h3>
      <p v-for="w in issues.warnings" :key="w.message" class="text-[15px] leading-[22px] text-mari-ink">{{ w.message }}</p>
    </section>
    <section v-if="editor.unplacedRooms.value.length || editor.unplacedBeds.value.length" class="flex flex-col gap-1 border-t border-line px-5 py-4" :aria-label="t('plan.editor.unplaced')">
      <h3 class="mb-1 text-[15px] font-semibold">{{ t('plan.editor.unplaced') }}</h3>
      <div v-for="r in editor.unplacedRooms.value" :key="r.id" class="flex min-h-11 items-center gap-2">
        <span class="min-w-0 flex-1 truncate" :title="r.name">{{ r.name }}</span>
        <UiButton size="sm" variant="quiet" class="h-11" :aria-label="t('plan.editor.putLabel', { name: r.name })" @click="editor.putRoom(r.id)">{{ t('plan.editor.put') }}</UiButton>
      </div>
      <div v-for="x in editor.unplacedBeds.value" :key="x.bed.id" class="flex min-h-11 items-center gap-2">
        <span class="min-w-0 flex-1 truncate">{{ bedLabel(x.room.name, x.bed.number) }}</span>
        <UiButton size="sm" variant="quiet" class="h-11" :aria-label="t('plan.editor.putLabel', { name: bedLabel(x.room.name, x.bed.number) })" @click="editor.putBed(x.room.id, x.bed.id)">{{ t('plan.editor.put') }}</UiButton>
      </div>
    </section>
  </aside>
</template>
