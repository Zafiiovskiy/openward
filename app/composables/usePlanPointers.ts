/** What a gesture does as its pointer moves, lifts or is cancelled (Escape, another gesture, leaving the page). */
export interface PointerHandlers {
  /** `dx`, `dy`: pixels from where it was pressed; called only once it has moved past a small slop. */
  move: (dx: number, dy: number, ev: PointerEvent) => void
  end: (moved: boolean) => void
  cancel: () => void
}

/**
 * The plan's pointers: mouse, pen and touch all arrive as pointer events. One finger follows
 * what it pressed (`track`) or pans the plan (`pan`); a second finger turns it into a pinch
 * that zooms and pans together.
 * @param box the canvas's scroll box, scrolled by panning and pinching
 * @param viewport the zoom a pinch changes
 * @returns `down` for every press, `track`, `pan`, and `cancel` for the gesture under way
 */
export function usePlanPointers(box: Ref<HTMLElement | undefined>, viewport: { scale: Ref<number>; zoomTo: (next: number, at?: { x: number; y: number }) => void }) {
  const fingers = new Map<number, { x: number; y: number }>()
  let gesture: { cancel: () => void } | null = null

  /**
   * A press: counts the pointer, and with a second finger starts a pinch. A drag on the plan never
   * selects the page's text.
   * @returns how many pointers are down now; 0 for a press to ignore (a mouse button other than the main one), 2 for a pinch
   */
  function down(e: PointerEvent): number {
    if (e.pointerType === 'mouse' && e.button !== 0) return 0
    e.preventDefault()
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) startPinch()
    return fingers.size
  }

  /** Follow one pointer until it lifts; `cancel` puts everything back. */
  function track(e: PointerEvent, on: PointerHandlers) {
    gesture?.cancel()
    const start = { x: e.clientX, y: e.clientY }
    const slop = e.pointerType === 'touch' ? 8 : 4
    let moved = false
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      const dx = ev.clientX - start.x
      const dy = ev.clientY - start.y
      if (!moved && Math.hypot(dx, dy) < slop) return
      moved = true
      on.move(dx, dy, ev)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancelled)
      gesture = null
    }
    const up = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; fingers.delete(ev.pointerId); stop(); on.end(moved) }
    const cancelled = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; fingers.delete(ev.pointerId); stop(); on.cancel() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancelled)
    gesture = { cancel: () => { stop(); on.cancel() } }
  }

  /**
   * Drag the plan about in its box.
   * @param tap runs when the pointer lifts without having moved
   */
  function pan(e: PointerEvent, tap: () => void) {
    const el = box.value
    const from = { left: el?.scrollLeft ?? 0, top: el?.scrollTop ?? 0 }
    track(e, {
      move: (dx, dy) => { if (el) { el.scrollLeft = from.left - dx; el.scrollTop = from.top - dy } },
      end: (moved) => { if (!moved) tap() },
      cancel: () => {},
    })
  }

  function startPinch() {
    gesture?.cancel()
    const el = box.value
    const ids = [...fingers.keys()]
    const gap = () => { const [a, b] = ids.map((i) => fingers.get(i)!); return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 } }
    const first = gap()
    const from = viewport.scale.value
    let last = first
    const move = (ev: PointerEvent) => {
      if (!fingers.has(ev.pointerId)) return
      fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      const now = gap()
      if (el) { el.scrollLeft -= now.x - last.x; el.scrollTop -= now.y - last.y }
      last = now
      viewport.zoomTo(from * (now.d / first.d), { x: now.x, y: now.y })
    }
    const up = (ev: PointerEvent) => {
      if (!fingers.has(ev.pointerId)) return
      fingers.clear()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      gesture = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    gesture = { cancel: () => up({ pointerId: ids[0]! } as PointerEvent) }
  }

  /**
   * Stop the gesture under way, putting back what it changed.
   * @returns whether there was one
   */
  function cancel(): boolean {
    if (!gesture) return false
    gesture.cancel()
    return true
  }

  onBeforeUnmount(cancel)

  return { down, track, pan, cancel }
}
