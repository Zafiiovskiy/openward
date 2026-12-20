<script setup lang="ts">
import { Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-vue-next'
import type { LayoutInput } from '#shared/schemas/ward'
import { bedLabel, bedState } from '#shared/utils/beds'
import { fromLayoutInput, sizeText, toLayoutInput } from '#shared/utils/plan'
import type { Edge, LayoutWarning, WardSetup } from '#shared/types/ward'
import { usePlanEditor } from '~/composables/usePlanEditor'
import { usePlanSelection } from '~/composables/usePlanSelection'
import type { PlanRoom, PlanSpace } from '~/components/ward/PlanCanvas.vue'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('plan.editor.title') })

/**
 * Settings › План поверху: place the ward's rooms, beds, doors and windows. Rooms stick to
 * each other's walls and never overlap; beds stay inside their room; a room grows when its
 * beds need it. Every change can be undone, and nothing is saved until "Зберегти".
 */
const toast = useToast()
const { confirm } = useConfirm()
const { data: ward, refresh } = await useFetch<WardSetup>('/api/ward')
const box = ref<HTMLElement>()
const canvas = ref<PlanSpace>()
const editor = usePlanEditor(ward, box, canvas)
const { layout, selected, drag, scale, note, issues, dirty, canUndo, canRedo, rooms } = editor
const { roomId, shape: roomShape, bed: selBed } = usePlanSelection(editor)
onMounted(editor.fit)

const problem = ref('')
const savedWarnings = ref<LayoutWarning[]>([])

const planRooms = computed<PlanRoom[]>(() => rooms.value.map((r) => ({
  id: r.id, name: r.name, shape: layout.value.rooms[r.id] ?? null,
  beds: r.beds.filter((b) => !b.archived).map((b) => ({
    id: b.id, number: b.number, state: bedState(b), place: layout.value.beds[b.id] ?? null,
    aria: t('plan.editor.bed', { bed: bedLabel(r.name, b.number) }),
  })),
})))

const liftedId = computed(() => (drag.value?.kind === 'room' || drag.value?.kind === 'bed' ? drag.value.id : null))
/** The turn being dragged, drawn on the canvas as it goes. */
const spin = computed(() => (drag.value?.kind === 'rotate' && drag.value.spin ? { id: drag.value.id, ...drag.value.spin } : null))
const highlightId = computed(() => (selected.value?.kind === 'opening' ? null : selected.value?.id ?? null))
const ghostRoom = computed(() => (drag.value?.kind === 'room' ? drag.value.ghost : null))
const px = (n: number) => n / scale.value

/** While a wall or a turn is dragged the cursor keeps the grip's shape, whatever the pointer passes over. */
const gripCursor = ref('grabbing')
const dragCursor = computed(() => (drag.value?.kind === 'rotate' || drag.value?.kind === 'wall' ? gripCursor.value : 'grabbing'))
function rotate(kind: 'room' | 'bed', id: string, e: PointerEvent, cursor: string) {
  gripCursor.value = cursor
  editor.pressRotate(kind, id, e)
}
function resize(edges: Edge[], e: PointerEvent, cursor: string) {
  gripCursor.value = cursor
  editor.pressWall(roomId.value!, edges, e)
}

/** A metre on screen, for the scale bar. */
const metre = computed(() => Math.round(100 * scale.value))
const placedRooms = computed(() => rooms.value.filter((r) => layout.value.rooms[r.id]).length)
const placedBeds = computed(() => Object.values(layout.value.beds).filter(Boolean).length)
const subtitle = computed(() => t('plan.editor.subtitle', {
  rooms: t('plan.editor.roomsOnPlan', { placed: placedRooms.value, count: rooms.value.length }),
  beds: t('plan.bedCount', { count: placedBeds.value }),
  size: sizeText(layout.value.floorPlan.width, layout.value.floorPlan.height),
}))

/** One line under the toolbar: what you can do now, or why the plan just held something back. */
const hint = computed(() => {
  const s = selected.value
  if (!s) return t('plan.editor.hints.none')
  if (s.kind === 'room') return t('plan.editor.hints.room')
  if (s.kind === 'bed') return t('plan.editor.hints.bed')
  return t('plan.editor.hints.opening')
})

/* ---- saving ---- */
async function suggest() {
  if (!(await confirm({ title: t('plan.editor.suggest.title'), text: t('plan.editor.suggest.text'), confirmLabel: t('plan.editor.suggest.confirm') }))) return
  editor.commit(fromLayoutInput(await $fetch<LayoutInput>('/api/ward/layout-suggestion')))
  editor.select(null)
  nextTick(editor.fit)
}
async function discard() {
  if (!(await confirm({ title: t('plan.editor.discard.title'), text: t('plan.editor.discard.text'), confirmLabel: t('common.cancelChanges'), cancelLabel: t('plan.editor.discard.keep'), danger: true }))) return
  editor.discard()
}
const saving = ref(false)
async function save() {
  problem.value = ''
  savedWarnings.value = []
  saving.value = true
  try {
    const result = await $fetch<{ message: string; warnings: LayoutWarning[] }>('/api/ward/layout', { method: 'PUT', body: toLayoutInput(layout.value) })
    toast.success(result.message)
    savedWarnings.value = result.warnings
    editor.markSaved()
    await refresh()
  } catch (error) {
    const items = apiErrors(error)
    problem.value = items.map((e) => e.message).join(' ') || genericError()
    const first = items.find((e) => e.field?.startsWith('beds.') || e.field?.startsWith('rooms.'))?.field
    if (first) editor.select({ kind: first.startsWith('beds.') ? 'bed' : 'room', id: first.split('.')[1]! })
  } finally {
    saving.value = false
  }
}
onBeforeRouteLeave(async () => {
  if (!dirty.value) return true
  return confirm({ title: t('plan.editor.leave.title'), text: t('plan.editor.leave.text'), confirmLabel: t('plan.editor.leave.confirm'), cancelLabel: t('plan.editor.leave.stay'), danger: true })
})
</script>

<template>
  <AppPage :title="t('plan.editor.title')" :back="{ to: '/settings/rooms', label: t('plan.rooms.title') }">
    <template #subtitle>
      <span>{{ subtitle }}</span>
      <span v-if="dirty" class="font-medium text-mari-ink">{{ t('plan.editor.unsaved') }}</span>
    </template>
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex gap-1">
          <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('plan.editor.undo')" :title="t('plan.editor.undoTitle')" :disabled="!canUndo" @click="editor.undo"><Undo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
          <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('plan.editor.redo')" :title="t('plan.editor.redoTitle')" :disabled="!canRedo" @click="editor.redo"><Redo2 :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        </div>
        <UiButton size="sm" class="h-11" @click="suggest">{{ t('plan.editor.arrange') }}</UiButton>
        <UiButton v-if="dirty" size="sm" class="h-11" @click="discard">{{ t('common.cancelChanges') }}</UiButton>
        <UiButton variant="primary" size="sm" class="h-11" :disabled="saving || !dirty || issues.errors.length > 0" @click="save">{{ t('common.save') }}</UiButton>
      </div>
    </template>

    <div class="flex flex-col gap-4">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiAlert v-else-if="savedWarnings.length" tone="info">{{ t('plan.editor.savedWarnings', { warnings: savedWarnings.map((w) => w.message).join(' ') }) }}</UiAlert>

      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <!-- The drawing board: toolbar, status line, canvas. -->
        <section class="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line" :aria-label="t('plan.editor.board')" @keydown="editor.onKey">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper px-3 py-2">
            <div class="flex items-center gap-1" role="group" :aria-label="t('plan.editor.zoom')">
              <UiButton size="sm" variant="quiet" class="h-11 w-11 px-0 text-ink" :aria-label="t('plan.editor.zoomOut')" @click="editor.zoom(1 / 1.25)"><Minus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
              <UiButton size="sm" variant="quiet" class="h-11 w-11 px-0 text-ink" :aria-label="t('plan.editor.zoomIn')" @click="editor.zoom(1.25)"><Plus :size="18" :stroke-width="1.75" aria-hidden="true" /></UiButton>
              <UiButton size="sm" variant="quiet" class="h-11" @click="editor.fit"><Maximize :size="16" :stroke-width="1.75" aria-hidden="true" />{{ t('plan.editor.fit') }}</UiButton>
            </div>
            <div class="flex items-center gap-2 text-[13px] text-muted" aria-hidden="true">
              <span class="block h-2 border-x-2 border-b-2 border-ink" :style="{ width: `${metre}px` }" />
              {{ t('plan.units.metres', { value: 1 }) }}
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
              ref="canvas"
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
                <WardPlanOverlay
                  :scale="scale"
                  :drag="drag"
                  :selected="selected"
                  :shape="roomShape"
                  :bed="selBed"
                  :shapes="layout.rooms"
                  @rotate="rotate"
                  @resize="resize"
                />
              </template>
            </WardPlanCanvas>
          </div>
        </section>

        <WardPlanInspector :editor="editor" />
      </div>
    </div>
  </AppPage>
</template>

<style scoped>
.plan-board.dragging, .plan-board.dragging :deep(*) { cursor: var(--drag-cursor) !important; }
</style>
