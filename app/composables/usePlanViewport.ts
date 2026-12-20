import { GRID, type FloorPlan } from '#shared/types/ward'

/** Room around the floor for grips and dimension lines: about 48 px on screen at any zoom. */
const MARGIN = 48
const clampScale = (s: number) => Math.max(0.06, Math.min(1.6, s))

/**
 * How the floor plan sits in its scroll box: the zoom, fitting the floor in, and zooming about a point.
 * @param box the canvas's scroll box
 * @param floor the floor's size now, for fitting
 * @returns `scale` (pixels per centimetre), `pad` (centimetres around the floor), `fit`, `zoomTo`, `zoom`, `onWheel`, `reach`
 */
export function usePlanViewport(box: Ref<HTMLElement | undefined>, floor: () => FloorPlan) {
  const scale = ref(0.3)
  const pad = computed(() => Math.max(60, Math.round(MARGIN / scale.value)))

  function fit() {
    const el = box.value
    if (!el) return
    const { width, height } = floor()
    // The board grows with the plan up to its tallest (68 % of the window, 720 px), so fit to that.
    const tallest = Math.min(window.innerHeight * 0.68, 720)
    scale.value = clampScale(Math.min(1.2, (el.clientWidth - 2 - 2 * MARGIN) / width, (tallest - 2 - 2 * MARGIN) / height))
    nextTick(() => { el.scrollLeft = 0; el.scrollTop = 0 })
  }
  /**
   * Zoom about a point of the canvas box, keeping what is under it in place.
   * @param at the point on the screen; the box's middle when left out
   */
  function zoomTo(next: number, at?: { x: number; y: number }) {
    const el = box.value
    const from = scale.value
    scale.value = clampScale(next)
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = at ? at.x - rect.left : el.clientWidth / 2
    const py = at ? at.y - rect.top : el.clientHeight / 2
    const cx = (el.scrollLeft + px) / from
    const cy = (el.scrollTop + py) / from
    nextTick(() => { el.scrollLeft = cx * scale.value - px; el.scrollTop = cy * scale.value - py })
  }
  const zoom = (by: number) => zoomTo(scale.value * by)
  /** Ctrl or ⌘ with the wheel (and a trackpad's pinch) zooms about the pointer. */
  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    zoomTo(scale.value * Math.exp(-e.deltaY / 300), { x: e.clientX, y: e.clientY })
  }
  /** How near (in cm) a wall must be to catch a dragged room: about a finger's width on screen. */
  const reach = () => Math.max(GRID, Math.min(60, 12 / scale.value))

  return { scale, pad, fit, zoomTo, zoom, onWheel, reach }
}
