<script setup lang="ts">
import { ImagePlus } from 'lucide-vue-next'

/**
 * Takes one image three ways: the file picker (`open` from the slot, put it on a button),
 * a file dragged onto the area, or an image pasted with Ctrl+V / ⌘V — a screenshot or a
 * picture copied from another app or page. It checks that it is an image and not bigger than
 * `maxBytes`, then emits `pick` with the file; a problem is emitted as `error` with words to
 * show in the form's `UiAlert`. Reading the image (and saying it can't be read) is the caller's.
 *
 * Paste listens on the whole page, so the user needn't find the area first, but never when
 * they paste into a text field or inside a dialog the area isn't in. Use one per page.
 */
const { accept = 'image/*', maxBytes, disabled = false } = defineProps<{
  accept?: string
  maxBytes: number
  disabled?: boolean
}>()
const emit = defineEmits<{ pick: [file: File]; error: [message: string] }>()

const zone = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const dragging = ref(false)
/* dragenter/dragleave fire for every child the pointer crosses: count them. */
let depth = 0
/* The shortcut in the hint follows the keyboard; decided after mount, the server can't tell. */
const pasteKeys = ref('Ctrl+V')

function open() {
  if (!disabled) input.value?.click()
}

function take(file: File | null | undefined) {
  if (!file || disabled) return
  if (!file.type.startsWith('image/')) { emit('error', t('common.image.notImage')); return }
  if (file.size > maxBytes) { emit('error', t('common.image.tooBig', { size: Math.floor(maxBytes / 1024 / 1024) })); return }
  emit('pick', file)
}

function onChange() {
  const file = input.value?.files?.[0]
  if (input.value) input.value.value = ''
  take(file)
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

function onDragEnter(event: DragEvent) {
  if (disabled || !hasFiles(event)) return
  event.preventDefault()
  depth++
  dragging.value = true
}
function onDragOver(event: DragEvent) {
  if (disabled || !hasFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}
function onDragLeave() {
  if (!dragging.value) return
  depth = Math.max(0, depth - 1)
  if (depth === 0) dragging.value = false
}
function onDrop(event: DragEvent) {
  if (!dragging.value) return
  event.preventDefault()
  depth = 0
  dragging.value = false
  take(event.dataTransfer?.files[0])
}

const editable = (el: Element | null) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)

function onPaste(event: ClipboardEvent) {
  if (disabled || !zone.value) return
  const target = event.target instanceof Element ? event.target : null
  if (editable(target) || editable(document.activeElement)) return
  const dialog = target?.closest('[role="dialog"], [role="alertdialog"], dialog')
  if (dialog && !dialog.contains(zone.value)) return
  const items = Array.from(event.clipboardData?.items ?? [])
  const item = items.find((i) => i.kind === 'file' && i.type.startsWith('image/')) ?? items.find((i) => i.kind === 'file')
  const file = item?.getAsFile() ?? event.clipboardData?.files[0]
  if (!file) return
  event.preventDefault()
  take(file)
}

onMounted(() => {
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) pasteKeys.value = '⌘V'
  document.addEventListener('paste', onPaste)
})
onBeforeUnmount(() => document.removeEventListener('paste', onPaste))

const hint = computed(() => t('common.image.hint', { keys: pasteKeys.value }))
</script>

<template>
  <div
    ref="zone"
    class="relative min-w-0"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <slot :open="open" :dragging="dragging" :hint="hint" />
    <div
      v-if="dragging"
      class="pointer-events-none absolute -inset-2 grid place-items-center rounded-xl border-2 border-dashed border-bp bg-bp-soft/95 text-bp"
      aria-hidden="true"
    >
      <span class="flex min-w-0 items-center gap-2 px-4 text-[17px] font-semibold">
        <ImagePlus :size="22" :stroke-width="1.75" class="shrink-0" />
        <span class="min-w-0 truncate">{{ t('common.image.drop') }}</span>
      </span>
    </div>
    <input ref="input" type="file" :accept="accept" class="sr-only" tabindex="-1" aria-hidden="true" @change="onChange">
  </div>
</template>
