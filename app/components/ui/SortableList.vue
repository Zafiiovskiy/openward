<script setup lang="ts" generic="T">
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-vue-next'
import { dropIndex, moveItem } from '~/utils/sortable'

/**
 * The one list whose order people set by hand. Each row has a grip to drag it (a floating copy
 * follows the pointer while the rows make way underneath, and its own place stays as a dashed
 * outline; Escape puts everything back), arrow buttons that move it one place, and the arrow keys
 * on the grip do the same. Row content and any extra buttons (remove) come in through slots.
 * `update:items` follows every step of a drag; `reordered` comes once the order is settled (a drop,
 * an arrow), for lists that save their order straight away.
 */
const { items, itemKey, itemLabel, label } = defineProps<{
  items: readonly T[]
  itemKey: (item: T) => string
  /** Names the row in the buttons' aria-labels: "Вище: Назва препарату". */
  itemLabel: (item: T) => string
  /** Names the list for screen readers. */
  label: string
}>()
const emit = defineEmits<{ 'update:items': [items: T[]]; reordered: [items: T[]] }>()
defineSlots<{
  default(props: { item: T; index: number }): unknown
  actions?(props: { item: T; index: number }): unknown
  empty?(): unknown
}>()

const move = (from: number, to: number) => {
  if (to < 0 || to >= items.length || from === to) return
  const next = moveItem(items, from, to)
  emit('update:items', next)
  return next
}
/** One step by an arrow button or key: the order is settled at once. */
const step = (from: number, to: number) => {
  const next = move(from, to)
  if (next) emit('reordered', next)
}

const rows = new Map<string, HTMLElement>()
const setRow = (key: string, el: unknown) => {
  if (el instanceof HTMLElement) rows.set(key, el)
  else rows.delete(key)
}

type Drag = { key: string; ghost: HTMLElement; dx: number; dy: number; pointerId: number; before: T[] }
const drag = shallowRef<Drag | null>(null)

function startDrag(index: number, event: PointerEvent) {
  if (event.button !== 0) return
  const item = items[index]
  const el = item === undefined ? undefined : rows.get(itemKey(item))
  if (!item || !el) return
  event.preventDefault()
  const rect = el.getBoundingClientRect()
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.removeAttribute('id')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.classList.add('fixed', 'z-50', 'pointer-events-none', 'rounded-xl', 'bg-raised', 'shadow-sheet', 'ring-1', 'ring-line', 'rotate-[-0.5deg]')
  Object.assign(ghost.style, { width: `${rect.width}px`, left: `${rect.left}px`, top: `${rect.top}px`, margin: '0' })
  document.body.appendChild(ghost)
  document.body.style.cursor = 'grabbing'
  drag.value = { key: itemKey(item), ghost, dx: event.clientX - rect.left, dy: event.clientY - rect.top, pointerId: event.pointerId, before: [...items] }
  try {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  } catch {
    // A pointer that cannot be captured still reports its moves to the window.
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onEnd)
  window.addEventListener('pointercancel', onEnd)
  window.addEventListener('keydown', onKey)
}

function onMove(event: PointerEvent) {
  const d = drag.value
  if (!d || event.pointerId !== d.pointerId) return
  d.ghost.style.left = `${event.clientX - d.dx}px`
  d.ghost.style.top = `${event.clientY - d.dy}px`
  const from = items.findIndex((item) => itemKey(item) === d.key)
  if (from === -1) return
  const boxes = items.map((item) => rows.get(itemKey(item))?.getBoundingClientRect() ?? null)
  move(from, dropIndex(boxes, from, event.clientY))
}

function endDrag(dropped = false) {
  const d = drag.value
  if (!d) return
  if (dropped && d.before.map(itemKey).join('\n') !== items.map(itemKey).join('\n')) emit('reordered', [...items])
  d.ghost.remove()
  document.body.style.cursor = ''
  drag.value = null
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onEnd)
  window.removeEventListener('pointercancel', onEnd)
  window.removeEventListener('keydown', onKey)
}

function onEnd(event: PointerEvent) {
  if (drag.value && event.pointerId !== drag.value.pointerId) return
  endDrag(true)
}

/** Escape cancels the drag and puts the rows back in their order before it. */
function onKey(event: KeyboardEvent) {
  const d = drag.value
  if (event.key !== 'Escape' || !d) return
  event.preventDefault()
  emit('update:items', d.before)
  endDrag()
}

/** Arrow keys on a grip move its row one place; focus stays on the same grip. */
function onGripKey(index: number, event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  step(index, index + (event.key === 'ArrowUp' ? -1 : 1))
}

onBeforeUnmount(endDrag)
</script>

<template>
  <TransitionGroup v-if="items.length" tag="ol" name="sortable" :aria-label="label" class="flex flex-col divide-y divide-line rounded-xl border border-line">
    <li
      v-for="(item, i) in items"
      :key="itemKey(item)"
      :ref="(el) => setRow(itemKey(item), el)"
      class="flex min-h-12 min-w-0 items-center gap-1 py-1 pr-1 pl-1 first:rounded-t-xl last:rounded-b-xl"
      :class="{ 'bg-bp-soft outline-1 -outline-offset-1 outline-bp outline-dashed [&>*]:invisible': drag?.key === itemKey(item) }"
    >
      <button
        type="button"
        class="grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted hover:bg-sheet hover:text-ink active:cursor-grabbing"
        :aria-label="t('app.ui.sortable.drag', { name: itemLabel(item) })"
        :title="t('app.ui.sortable.dragHint')"
        @pointerdown="startDrag(i, $event)"
        @keydown="onGripKey(i, $event)"
      >
        <GripVertical :size="18" :stroke-width="1.75" aria-hidden="true" />
      </button>
      <div class="min-w-0 flex-1">
        <slot :item="item" :index="i" />
      </div>
      <button type="button" class="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sheet disabled:opacity-30" :disabled="i === 0" :aria-label="t('app.ui.sortable.up', { name: itemLabel(item) })" @click="step(i, i - 1)"><ArrowUp :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
      <button type="button" class="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sheet disabled:opacity-30" :disabled="i === items.length - 1" :aria-label="t('app.ui.sortable.down', { name: itemLabel(item) })" @click="step(i, i + 1)"><ArrowDown :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
      <slot name="actions" :item="item" :index="i" />
    </li>
  </TransitionGroup>
  <div v-else class="rounded-xl border border-line px-4 py-3 text-muted"><slot name="empty" /></div>
</template>

<style scoped>
.sortable-move {
  transition: transform 180ms var(--ease-glide);
}
@media (prefers-reduced-motion: reduce) {
  .sortable-move { transition: none; }
}
</style>
