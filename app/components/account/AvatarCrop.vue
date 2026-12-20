<script setup lang="ts">
import { clampCrop, drawCrop, encodeAvatar, type Crop } from '~/utils/avatar'

/**
 * Places a chosen photo in the circle before it is saved: drag it (or use the arrow keys) and
 * zoom with the slider or the wheel. The photo is decoded here and never leaves the browser
 * whole; only the cropped, compressed circle is sent (`save` gets its data URL).
 */
const open = defineModel<boolean>('open', { required: true })
const { image } = defineProps<{ image: ImageBitmap | null }>()
const emit = defineEmits<{ save: [dataUrl: string] }>()

/** The crop box on screen, in CSS pixels. */
const BOX = 280
const canvas = ref<HTMLCanvasElement>()
const crop = ref<Crop>({ zoom: 1, x: 0, y: 0 })
const pending = ref(false)
const problem = ref('')

watch(() => image, () => { crop.value = { zoom: 1, x: 0, y: 0 }; problem.value = '' })

function set(next: Crop) {
  if (image) crop.value = clampCrop({ ...next, zoom: Math.min(4, Math.max(1, next.zoom)) }, image.width, image.height, BOX)
}

/** The preview: the photo, dimmed outside the circle, with the circle's edge drawn in. */
function paint() {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx || !image) return
  const dpr = window.devicePixelRatio || 1
  const size = Math.round(BOX * dpr)
  if (el.width !== size) { el.width = size; el.height = size }
  ctx.clearRect(0, 0, size, size)
  drawCrop(ctx, image, crop.value, BOX, size)
  ctx.save()
  ctx.fillStyle = 'rgb(16 19 26 / 0.55)'
  ctx.beginPath()
  ctx.rect(0, 0, size, size)
  ctx.arc(size / 2, size / 2, size / 2 - dpr, 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  ctx.strokeStyle = 'rgb(255 255 255 / 0.9)'
  ctx.lineWidth = 2 * dpr
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - dpr, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}
watch([crop, canvas, () => image, open], () => nextTick(paint), { deep: true })

let drag: { id: number; x: number; y: number; from: Crop } | null = null
function down(e: PointerEvent) {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...crop.value } }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  set({ ...drag.from, x: drag.from.x + e.clientX - drag.x, y: drag.from.y + e.clientY - drag.y })
}
const up = () => (drag = null)
function wheel(e: WheelEvent) {
  set({ ...crop.value, zoom: crop.value.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) })
}
function key(e: KeyboardEvent) {
  const step = e.shiftKey ? 40 : 10
  const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
  const by = moves[e.key]
  if (by) { e.preventDefault(); set({ ...crop.value, x: crop.value.x + by[0], y: crop.value.y + by[1] }) }
  if (e.key === '+' || e.key === '=') set({ ...crop.value, zoom: crop.value.zoom * 1.1 })
  if (e.key === '-') set({ ...crop.value, zoom: crop.value.zoom / 1.1 })
}
const zoom = computed({ get: () => crop.value.zoom, set: (v: number) => set({ ...crop.value, zoom: Number(v) }) })

async function save() {
  if (!image) return
  pending.value = true
  problem.value = ''
  try {
    emit('save', await encodeAvatar(image, crop.value, BOX))
  } catch {
    problem.value = t('account.validation.imageTooBig')
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UiDialog v-model:open="open" :title="t('account.crop.title')" :description="t('account.crop.help')" size="sm">
    <div class="flex flex-col items-center gap-5">
      <UiAlert v-if="problem" class="self-stretch">{{ problem }}</UiAlert>
      <canvas
        ref="canvas"
        tabindex="0"
        role="img"
        :aria-label="t('account.crop.area')"
        class="size-[280px] max-w-full cursor-grab touch-none rounded-lg bg-sheet active:cursor-grabbing"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @wheel.prevent="wheel"
        @keydown="key"
      />
      <label class="flex w-full max-w-[280px] items-center gap-3 text-[15px] font-medium">
        <span class="shrink-0">{{ t('account.crop.zoom') }}</span>
        <input v-model.number="zoom" type="range" min="1" max="4" step="0.01" class="h-11 min-w-0 flex-1 accent-bp">
      </label>
    </div>
    <template #footer>
      <UiButton @click="open = false">{{ t('common.cancel') }}</UiButton>
      <UiButton variant="primary" :disabled="pending || !image" @click="save">{{ t('account.crop.save') }}</UiButton>
    </template>
  </UiDialog>
</template>
