import { GRID, MIN_ROOM, footprint, type BedPlace, type BedsOf, type Edge, type Opening, type PlanLayout, type RoomShape, type Rotation, type WardSetup } from '#shared/types/ward'
import { arrangeRoom, fitOpening, fitRoomToBeds, floorOf, headOf, layoutIssues, moveBed, moveRoom, placeBed, placeOpening, placeRoom, resizeRoom, turnBed, turnRoom, wallAt, type Guide, type Rect, type ResizeStop } from '#shared/utils/plan'
import type { MessageKey } from '#shared/i18n'
import type { PlanPart } from '~/components/ward/PlanCanvas.vue'

/** What the side panel edits: a room, a bed, or one door or window of a room (`index` in its openings). */
export type PlanSelection = { kind: 'room'; id: string } | { kind: 'bed'; id: string } | { kind: 'opening'; id: string; index: number }
/** What the canvas draws while something is being dragged. Guides are in floor coordinates. */
export interface PlanDrag {
  kind: 'room' | 'bed' | 'wall' | 'opening' | 'rotate'
  id: string
  ghost: Rect | null
  guides: Guide[]
  blocked: string[]
  edges: Edge[]
  /** While turning: how far the pointer has turned it (degrees, clockwise) about which point, drawn as it goes. */
  spin?: { angle: number; x: number; y: number }
  /** While turning: where it will land when let go (a quarter turn once past 45°). */
  target?: Rect | null
}
/** The line under the toolbar: a hint, or why the plan held something back. */
export interface PlanNote { text: string; tone: 'info' | 'stop' }

/** Why a wall stopped where it did, in words. */
const wallStop = (stop: Exclude<ResizeStop, null>) => (stop === 'beds' ? t('plan.editor.notes.wallAtBed') : stop === 'small' ? t('plan.editor.notes.roomTooSmall', { min: MIN_ROOM }) : t('plan.editor.notes.floorEdgeRooms'))
/** Each wall's name for the panel's choices ("Верхня"), as message keys. */
export const WALL_LABEL: Record<Edge, MessageKey> = { n: 'plan.walls.label.n', e: 'plan.walls.label.e', s: 'plan.walls.label.s', w: 'plan.walls.label.w' }

/**
 * The floor plan editor's state and gestures. The layout lives here until "Зберегти"; every
 * change goes through the shared plan rules (`#shared/utils/plan`), so what the editor lets
 * you do is exactly what the server accepts. Mouse, pen and touch all arrive as pointer events:
 * one finger moves what it touches (or the plan, on empty floor), two fingers zoom.
 * @param ward the ward as loaded; the editor starts from its rooms and beds
 * @param box the canvas's scroll box, for fitting and zooming about a point
 * @returns the layout and selection, undo history, `dirty` and `markSaved` for "Зберегти", and the canvas's and panel's handlers
 */
export function usePlanEditor(ward: Ref<WardSetup | null | undefined>, box: Ref<HTMLElement | undefined>) {
  const rooms = computed(() => (ward.value?.rooms ?? []).filter((r) => !r.archived))
  const bedsOf = computed<BedsOf>(() => Object.fromEntries(rooms.value.map((r) => [r.id, r.beds.filter((b) => !b.archived).map((b) => b.id as string)])))
  const roomOfBed = (bedId: string) => rooms.value.find((r) => r.beds.some((b) => b.id === bedId))
  const nameOf = (roomId: string) => rooms.value.find((r) => r.id === roomId)?.name ?? ''

  const fromWard = (w: WardSetup): PlanLayout => {
    const live = w.rooms.filter((r) => !r.archived)
    const shapes = Object.fromEntries(live.map((r) => [r.id, r.shape]))
    return {
      floorPlan: w.floorPlan ?? floorOf(shapes),
      rooms: shapes,
      beds: Object.fromEntries(live.flatMap((r) => r.beds.filter((b) => !b.archived).map((b) => [b.id, b.place]))),
    }
  }
  const layout = ref<PlanLayout>(fromWard(ward.value!))
  const snapshot = () => JSON.stringify(layout.value)
  const savedJson = ref(snapshot())
  const dirty = computed(() => snapshot() !== savedJson.value)
  const past = ref<string[]>([])
  const future = ref<string[]>([])
  const note = ref<PlanNote | null>(null)
  const selected = ref<PlanSelection | null>(null)
  const drag = ref<PlanDrag | null>(null)

  function remember(before: string) { past.value = [...past.value.slice(-49), before]; future.value = [] }
  function restore(json: string) {
    layout.value = JSON.parse(json) as PlanLayout
    const s = selected.value
    // What was selected may be gone from the plan after stepping back.
    if (s && (s.kind === 'bed' ? !layout.value.beds[s.id] : !layout.value.rooms[s.id] || (s.kind === 'opening' && !layout.value.rooms[s.id]!.openings[s.index]))) selected.value = null
    note.value = null
  }
  function undo() { const prev = past.value.pop(); if (!prev) return; future.value.push(snapshot()); restore(prev) }
  function redo() { const next = future.value.pop(); if (!next) return; past.value.push(snapshot()); restore(next) }
  function markSaved() { savedJson.value = snapshot() }
  function discard() { restore(savedJson.value); past.value = []; future.value = [] }

  /** Take a new layout as one step that can be undone. The floor follows the rooms. */
  function commit(next: PlanLayout, message?: PlanNote | null) {
    const before = snapshot()
    layout.value = { ...next, floorPlan: floorOf(next.rooms) }
    if (snapshot() !== before) remember(before)
    note.value = message ?? null
  }
  const stopNote = (text: string): PlanNote => ({ text, tone: 'stop' })
  const names = (ids: string[]) => ids.map(nameOf).join(', ')

  /* ---- zoom ---- */
  const scale = ref(0.3)
  /** Room around the floor for grips and dimension lines: about 48 px on screen at any zoom. */
  const MARGIN = 48
  const pad = computed(() => Math.max(60, Math.round(MARGIN / scale.value)))
  const clampScale = (s: number) => Math.max(0.06, Math.min(1.6, s))
  function fit() {
    const el = box.value
    if (!el) return
    const { width, height } = layout.value.floorPlan
    // The board grows with the plan up to its tallest (68 % of the window, 720 px), so fit to that.
    const tallest = Math.min(window.innerHeight * 0.68, 720)
    scale.value = clampScale(Math.min(1.2, (el.clientWidth - 2 - 2 * MARGIN) / width, (tallest - 2 - 2 * MARGIN) / height))
    nextTick(() => { el.scrollLeft = 0; el.scrollTop = 0 })
  }
  /** Zoom about a point of the canvas box (its middle by default), keeping what is under it in place. */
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
  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    zoomTo(scale.value * Math.exp(-e.deltaY / 300), { x: e.clientX, y: e.clientY })
  }
  /** How near (in cm) a wall must be to catch a dragged room: about a finger's width on screen. */
  const reach = () => Math.max(GRID, Math.min(60, 12 / scale.value))

  /* ---- pointer gestures ---- */
  const fingers = new Map<number, { x: number; y: number }>()
  let gesture: { cancel: () => void } | null = null

  function select(next: PlanSelection | null) {
    selected.value = next
    note.value = null
  }
  const selectionFor = (part: PlanPart, id: string, index?: number): PlanSelection | null =>
    part === 'room' ? { kind: 'room', id } : part === 'bed' ? { kind: 'bed', id } : part === 'opening' ? { kind: 'opening', id, index: index ?? 0 } : null

  /** A press on the canvas: a room, a bed, a door or window, or empty floor. */
  function press(part: PlanPart, id: string, e: PointerEvent, index?: number) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // A drag on the plan never selects the page's text.
    e.preventDefault()
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) return startPinch()
    if (fingers.size > 2) return
    if (part !== 'floor') {
      select(selectionFor(part, id, index))
      ;(e.currentTarget as SVGElement | null)?.focus?.({ preventScroll: true })
    }
    if (part === 'floor') startPan(e)
    else if (part === 'room') startMove(e, id, { kind: 'room', id, edges: [] })
    else if (part === 'bed') startMove(e, id, { kind: 'bed', id, edges: [] })
    else startMove(e, id, { kind: 'opening', id, edges: [], index: index ?? 0 })
  }
  /** A press on a wall or corner of the selected room: drag to resize. */
  function pressWall(id: string, edges: Edge[], e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) return startPinch()
    startMove(e, id, { kind: 'wall', id, edges })
  }

  /** A press just outside a corner of the selected room or bed: drag round to turn it. */
  function pressRotate(kind: 'room' | 'bed', id: string, e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) return startPinch()
    startRotate(e, kind, id)
  }

  /** Follow one pointer until it lifts; `cancel` puts everything back. */
  function track(e: PointerEvent, on: { move: (dx: number, dy: number, ev: PointerEvent) => void; end: (moved: boolean) => void; cancel: () => void }) {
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

  function startPan(e: PointerEvent) {
    const el = box.value
    const from = { left: el?.scrollLeft ?? 0, top: el?.scrollTop ?? 0 }
    track(e, {
      move: (dx, dy) => { if (el) { el.scrollLeft = from.left - dx; el.scrollTop = from.top - dy } },
      end: (moved) => { if (!moved) select(null) },
      cancel: () => {},
    })
  }

  function startPinch() {
    gesture?.cancel()
    const el = box.value
    const ids = [...fingers.keys()]
    const gap = () => { const [a, b] = ids.map((i) => fingers.get(i)!); return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 } }
    const first = gap()
    const from = scale.value
    let last = first
    const move = (ev: PointerEvent) => {
      if (!fingers.has(ev.pointerId)) return
      fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      const now = gap()
      if (el) { el.scrollLeft -= now.x - last.x; el.scrollTop -= now.y - last.y }
      last = now
      zoomTo(from * (now.d / first.d), { x: now.x, y: now.y })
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

  function startMove(e: PointerEvent, id: string, what: { kind: PlanDrag['kind']; id: string; edges: Edge[]; index?: number }) {
    const before = snapshot()
    const origin = JSON.parse(before) as PlanLayout
    const room = what.kind === 'bed' ? roomOfBed(id) : rooms.value.find((r) => r.id === id)
    const shape = room ? origin.rooms[room.id] : null
    if (!room || !shape) return
    const k = scale.value
    const others = (bedsOf.value[room.id] ?? []).filter((b) => b !== id).map((b) => origin.beds[b]).filter((p): p is BedPlace => !!p)
    const bed = what.kind === 'bed' ? origin.beds[id] : null
    const ghost: Rect | null = what.kind === 'room' ? { x: shape.x, y: shape.y, w: shape.w, h: shape.h } : bed ? { ...footprint(bed), x: shape.x + bed.x, y: shape.y + bed.y } : null
    /** While dragging the floor only grows, so the canvas doesn't shrink under the pointer. */
    const withFloor = (l: PlanLayout): PlanLayout => { const f = floorOf(l.rooms); return { ...l, floorPlan: { width: Math.max(origin.floorPlan.width, f.width), height: Math.max(origin.floorPlan.height, f.height) } } }
    const show = (guides: Guide[], blocked: string[] = []) => { drag.value = { kind: what.kind, id, ghost, guides, blocked, edges: what.edges } }

    track(e, {
      move: (dx, dy, ev) => {
        const cm = { x: dx / k, y: dy / k }
        if (what.kind === 'room') {
          const at = moveRoom(origin.rooms, id, { x: shape.x + cm.x, y: shape.y + cm.y }, reach())
          layout.value = withFloor({ ...origin, rooms: { ...origin.rooms, [id]: { ...shape, x: at.x, y: at.y } } })
          const walls = at.guides.filter((g) => g.wall)
          note.value = at.blockedBy.length
            ? stopNote(t('plan.editor.notes.roomBlocked', { others: names(at.blockedBy), room: room.name }))
            : walls.length ? { tone: 'info', text: t('plan.editor.notes.roomSnapped', { room: room.name }) } : null
          show(at.guides, at.blockedBy)
        } else if (what.kind === 'bed' && bed) {
          const at = moveBed(shape, others, bed, { x: bed.x + cm.x, y: bed.y + cm.y }, Math.min(30, reach()))
          if (!at) return
          layout.value = { ...origin, beds: { ...origin.beds, [id]: { ...bed, x: at.x, y: at.y } } }
          note.value = at.stop === 'wall' ? stopNote(t('plan.editor.notes.bedInRoom', { room: room.name })) : at.stop === 'bed' ? stopNote(t('plan.editor.notes.bedsNoOverlap')) : null
          show(at.guides.map((g) => ({ ...g, at: g.at + (g.axis === 'x' ? shape.x : shape.y), from: g.from + (g.axis === 'x' ? shape.y : shape.x), to: g.to + (g.axis === 'x' ? shape.y : shape.x) })))
        } else if (what.kind === 'wall') {
          let next = origin
          let stop: ResizeStop = null
          const stickTo = (edge: Edge, value: number) => {
            const lines = Object.entries(origin.rooms).filter(([key, r]) => key !== id && r).flatMap(([, r]) => (edge === 'e' || edge === 'w' ? [r!.x, r!.x + r!.w] : [r!.y, r!.y + r!.h]))
            const near = lines.filter((l) => Math.abs(l - value) <= reach()).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0]
            return near ?? Math.round(value / GRID) * GRID
          }
          for (const edge of what.edges) {
            const wall = edge === 'e' ? shape.x + shape.w + cm.x : edge === 'w' ? shape.x + cm.x : edge === 's' ? shape.y + shape.h + cm.y : shape.y + cm.y
            const result = resizeRoom(next, bedsOf.value, id, edge, stickTo(edge, wall))
            next = result.layout
            stop = stop ?? result.stop
          }
          layout.value = withFloor(next)
          note.value = stop ? stopNote(wallStop(stop)) : null
          const now = next.rooms[id]!
          show(guidesNear(now, id, next))
        } else if (what.kind === 'opening') {
          const m = (box.value?.querySelector('svg') as SVGSVGElement | null)?.getScreenCTM()
          if (!m) return
          const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse())
          const index = what.index ?? 0
          const opening = shape.openings[index]!
          const wall = wallAt(shape, { x: p.x - shape.x, y: p.y - shape.y })
          const placedAt = placeOpening(shape, index, wall.edge, wall.along - opening.width / 2)
          if (!placedAt) { note.value = stopNote(t(opening.kind === 'door' ? 'plan.editor.notes.noRoomForDoor' : 'plan.editor.notes.noRoomForWindow')); return }
          layout.value = { ...origin, rooms: { ...origin.rooms, [id]: { ...shape, openings: shape.openings.map((o, i) => (i === index ? placedAt : o)) } } }
          note.value = null
          show([])
        }
      },
      end: (moved) => {
        drag.value = null
        if (!moved) return
        layout.value = { ...layout.value, floorPlan: floorOf(layout.value.rooms) }
        if (snapshot() !== before) remember(before)
        // The reason something stopped stays readable after the drop; plain snapping doesn't need words any more.
        if (note.value?.tone !== 'stop') note.value = null
      },
      cancel: () => { drag.value = null; layout.value = origin; note.value = null },
    })
  }
  /**
   * Turn a room or bed by dragging round its middle. While dragging it turns smoothly with the
   * pointer, and a dashed outline shows where it will land; let go past 45° and it settles on
   * the nearest quarter turn (beds, doors and windows with a room), under 45° it goes back.
   */
  function startRotate(e: PointerEvent, kind: 'room' | 'bed', id: string) {
    const before = snapshot()
    const origin = JSON.parse(before) as PlanLayout
    const room = kind === 'bed' ? roomOfBed(id) : rooms.value.find((r) => r.id === id)
    const shape = room ? origin.rooms[room.id] : null
    const bed = kind === 'bed' ? origin.beds[id] : null
    const svg = box.value?.querySelector('svg')
    const m = svg?.getScreenCTM()
    if (!room || !shape || !m || (kind === 'bed' && !bed)) return
    const f = bed ? footprint(bed) : null
    const middle = f ? { x: shape.x + f.x + f.w / 2, y: shape.y + f.y + f.h / 2 } : { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 }
    const c = new DOMPoint(middle.x, middle.y).matrixTransform(m)
    const angle = (x: number, y: number) => (Math.atan2(y - c.y, x - c.x) * 180) / Math.PI
    let last = angle(e.clientX, e.clientY)
    let total = 0
    let quarters = 0
    let landing: PlanLayout | null = null
    const ghost: Rect = f ? { x: shape.x + f.x, y: shape.y + f.y, w: f.w, h: f.h } : { x: shape.x, y: shape.y, w: shape.w, h: shape.h }
    const hint: PlanNote = { tone: 'info', text: t(kind === 'room' ? 'plan.editor.notes.turnRoomHint' : 'plan.editor.notes.turnBedHint') }
    note.value = hint
    drag.value = { kind: 'rotate', id, ghost, guides: [], blocked: [], edges: [], spin: { angle: 0, ...middle }, target: null }
    /** Where it lands for a number of quarter turns, and what to say about it. */
    const land = (q: number): { layout: PlanLayout | null; rect: Rect | null; note: PlanNote } => {
      const degrees = (((q % 4) + 4) % 4) * 90
      if (!degrees) return { layout: null, rect: null, note: hint }
      if (kind === 'room') {
        const result = turnRoom(origin, bedsOf.value, id, q)
        const r = result.layout.rooms[id]!
        return {
          layout: result.layout, rect: { x: r.x, y: r.y, w: r.w, h: r.h },
          note: result.moved
            ? stopNote(t('plan.editor.notes.releaseRoomMoved', { degrees, room: room.name }))
            : { tone: 'info', text: t('plan.editor.notes.releaseRoom', { degrees }) },
        }
      }
      const next = turnBed(origin, bedsOf.value, room.id, id, headOf(((bed!.rotation + degrees) % 360) as Rotation))
      if (!next) return { layout: null, rect: null, note: stopNote(t('plan.editor.notes.bedCannotTurnRelease')) }
      const s2 = next.rooms[room.id]!
      const fp = footprint(next.beds[id]!)
      return { layout: next, rect: { x: s2.x + fp.x, y: s2.y + fp.y, w: fp.w, h: fp.h }, note: { tone: 'info', text: t('plan.editor.notes.releaseBed', { degrees }) } }
    }
    track(e, {
      move: (_dx, _dy, ev) => {
        // Add up small steps, so turning past half a circle keeps counting the same way.
        const now = angle(ev.clientX, ev.clientY)
        total += ((now - last + 540) % 360) - 180
        last = now
        const q = Math.round(total / 90)
        if (q !== quarters || !drag.value?.target) {
          quarters = q
          const l = land(q)
          landing = l.layout
          note.value = l.note
          // The floor makes room for where it would land, so the outline is never cut off.
          const fl = landing ? floorOf(landing.rooms) : origin.floorPlan
          layout.value = { ...origin, floorPlan: { width: Math.max(origin.floorPlan.width, fl.width), height: Math.max(origin.floorPlan.height, fl.height) } }
          drag.value = { ...drag.value!, target: l.rect }
        }
        drag.value = { ...drag.value!, spin: { angle: total, ...middle } }
      },
      end: () => {
        drag.value = null
        note.value = null
        if (!landing) return
        const fl = floorOf(landing.rooms)
        layout.value = { ...landing, floorPlan: fl }
        if (snapshot() !== before) remember(before)
        const moved = kind === 'room' && land(quarters).note.tone === 'stop'
        if (moved) note.value = stopNote(t('plan.editor.notes.turnedBeside', { room: room.name }))
      },
      cancel: () => { drag.value = null; layout.value = origin; note.value = null },
    })
  }

  /** Guides for a room's walls against the others, used while a wall is dragged. */
  function guidesNear(rect: Rect, id: string, l: PlanLayout): Guide[] {
    const others = Object.entries(l.rooms).filter(([key, r]) => key !== id && r).map(([, r]) => r as Rect)
    return moveRoom({ self: rect, ...Object.fromEntries(others.map((r, i) => [`o${i}`, r])) }, 'self', rect, 0).guides.filter((g) => g.wall)
  }

  /* ---- keyboard ---- */
  function nudge(dx: number, dy: number) {
    const s = selected.value
    if (!s) return
    if (s.kind === 'room') {
      const shape = layout.value.rooms[s.id]
      if (!shape) return
      // As far as it goes: a long step shortens until the way is free.
      for (let step = Math.max(Math.abs(dx), Math.abs(dy)); step >= GRID; step -= GRID) {
        const to = { x: shape.x + Math.sign(dx) * step, y: shape.y + Math.sign(dy) * step }
        const at = moveRoom(layout.value.rooms, s.id, to, 0)
        if (at.x === to.x && at.y === to.y) return commit({ ...layout.value, rooms: { ...layout.value.rooms, [s.id]: { ...shape, ...to } } })
      }
      const way = moveRoom(layout.value.rooms, s.id, { x: shape.x + Math.sign(dx) * GRID, y: shape.y + Math.sign(dy) * GRID }, 0)
      note.value = stopNote(way.blockedBy.length ? t('plan.editor.notes.roomNext', { others: names(way.blockedBy) }) : t('plan.editor.notes.floorEdge'))
    } else if (s.kind === 'bed') {
      const room = roomOfBed(s.id)
      const bed = layout.value.beds[s.id]
      const shape = room && layout.value.rooms[room.id]
      if (!room || !bed || !shape) return
      const others = (bedsOf.value[room.id] ?? []).filter((b) => b !== s.id).map((b) => layout.value.beds[b]).filter((p): p is BedPlace => !!p)
      for (let step = Math.max(Math.abs(dx), Math.abs(dy)); step >= GRID; step -= GRID) {
        const to = { x: bed.x + Math.sign(dx) * step, y: bed.y + Math.sign(dy) * step }
        const at = moveBed(shape, others, bed, to, 0)
        if (at && at.x === to.x && at.y === to.y) return commit({ ...layout.value, beds: { ...layout.value.beds, [s.id]: { ...bed, ...to } } })
      }
      note.value = stopNote(t('plan.editor.notes.bedNext'))
    } else {
      const shape = layout.value.rooms[s.id]
      const o = shape?.openings[s.index]
      if (!shape || !o) return
      const along = o.edge === 'n' || o.edge === 's' ? dx : dy
      if (along) setOpening(s.id, s.index, { offset: o.offset + along })
    }
  }
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement | null)?.closest('input, select, textarea')) return
    const mod = e.metaKey || e.ctrlKey
    if (mod && (e.key === 'z' || e.key === 'я')) { e.preventDefault(); return e.shiftKey ? redo() : undo() }
    if (e.key === 'Escape') { if (gesture) gesture.cancel(); else select(null); return }
    const s = selected.value
    if (!s || mod) return
    const step = e.shiftKey ? 50 : GRID
    const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key]
    if (d) { e.preventDefault(); nudge(d[0], d[1]) }
    if (['r', 'R', 'к', 'К'].includes(e.key) && s.kind === 'bed') { e.preventDefault(); turn(s.id) }
    if (['r', 'R', 'к', 'К'].includes(e.key) && s.kind === 'room') { e.preventDefault(); turnWholeRoom(s.id, e.shiftKey ? -1 : 1) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && s.kind === 'opening') { e.preventDefault(); removeOpening(s.id, s.index) }
  }

  /* ---- actions from the side panel ---- */
  /** Turn a bed a quarter turn, or head to a given wall. */
  function turn(bedId: string, head?: Edge) {
    const room = roomOfBed(bedId)
    if (!room) return
    const next = turnBed(layout.value, bedsOf.value, room.id, bedId, head)
    if (!next) { note.value = stopNote(t('plan.editor.notes.bedCannotTurn')); return }
    const grew = next.rooms[room.id]!.w !== layout.value.rooms[room.id]!.w || next.rooms[room.id]!.h !== layout.value.rooms[room.id]!.h
    commit(next, grew ? { tone: 'info', text: t('plan.editor.notes.roomGrewForBed', { room: room.name }) } : null)
  }
  /** Turn a room a quarter turn (clockwise; -1 anticlockwise) with everything in it. */
  function turnWholeRoom(roomId: string, quarters = 1) {
    const result = turnRoom(layout.value, bedsOf.value, roomId, quarters)
    commit(result.layout, result.moved ? stopNote(t('plan.editor.notes.turnedBeside', { room: nameOf(roomId) })) : null)
  }
  function unplaceBed(bedId: string) { commit({ ...layout.value, beds: { ...layout.value.beds, [bedId]: null } }); selected.value = null }
  /** Put a bed on the plan; a full room grows for it. */
  function putBed(roomId: string, bedId: string) {
    const was = layout.value.rooms[roomId]
    const next = placeBed(layout.value, bedsOf.value, roomId, bedId)
    const now = next.rooms[roomId]
    commit(next, was && now && (was.w !== now.w || was.h !== now.h) ? { tone: 'info', text: t('plan.editor.notes.roomGrewOneBed', { room: nameOf(roomId) }) } : null)
    selected.value = { kind: 'bed', id: bedId }
  }
  /** Put a room on the plan beside the last placed one, beds inside. */
  function putRoom(roomId: string) {
    const beside = [...rooms.value].reverse().find((r) => layout.value.rooms[r.id])?.id
    commit(placeRoom(layout.value, bedsOf.value, roomId, beside))
    selected.value = { kind: 'room', id: roomId }
  }
  function unplaceRoom(roomId: string) {
    const beds = Object.fromEntries((bedsOf.value[roomId] ?? []).map((b) => [b, null]))
    commit({ ...layout.value, rooms: { ...layout.value.rooms, [roomId]: null }, beds: { ...layout.value.beds, ...beds } })
    selected.value = null
  }
  function arrange(roomId: string, wall: Edge) { commit(arrangeRoom(layout.value, bedsOf.value, roomId, wall)) }
  function fitToBeds(roomId: string) { commit(fitRoomToBeds(layout.value, bedsOf.value, roomId)) }

  /** Typed sizes and places: applied if the plan allows, otherwise the reason comes back for the field. */
  function setRoomSize(roomId: string, side: 'w' | 'h', value: number): string | null {
    const shape = layout.value.rooms[roomId]
    if (!shape) return null
    const result = resizeRoom(layout.value, bedsOf.value, roomId, side === 'w' ? 'e' : 's', (side === 'w' ? shape.x : shape.y) + value)
    if (result.stop) return result.stop === 'beds' ? t('plan.editor.notes.bedInTheWay', { min: result.layout.rooms[roomId]![side] }) : wallStop(result.stop)
    commit(result.layout)
    return null
  }
  function setRoomPlace(roomId: string, axis: 'x' | 'y', value: number): string | null {
    const shape = layout.value.rooms[roomId]
    if (!shape) return null
    if (value < 0) return t('plan.validation.min', { min: 0 })
    const to = { x: shape.x, y: shape.y, [axis]: value }
    const at = moveRoom(layout.value.rooms, roomId, to, 0)
    if (at.blockedBy.length) return t('plan.editor.notes.roomThere', { others: names(at.blockedBy) })
    commit({ ...layout.value, rooms: { ...layout.value.rooms, [roomId]: { ...shape, ...to } } })
    return null
  }
  function setBedPlace(bedId: string, axis: 'x' | 'y', value: number): string | null {
    const room = roomOfBed(bedId)
    const bed = layout.value.beds[bedId]
    const shape = room && layout.value.rooms[room.id]
    if (!room || !bed || !shape) return null
    const others = (bedsOf.value[room.id] ?? []).filter((b) => b !== bedId).map((b) => layout.value.beds[b]).filter((p): p is BedPlace => !!p)
    const to = { x: bed.x, y: bed.y, [axis]: value }
    const at = moveBed(shape, others, bed, to, 0)
    if (!at || at.x !== to.x || at.y !== to.y) return at?.stop === 'bed' ? t('plan.editor.notes.bedThere') : t('plan.editor.notes.bedThroughWall', { min: GRID, max: (axis === 'x' ? shape.w - footprint(bed).w : shape.h - footprint(bed).h) - GRID })
    commit({ ...layout.value, beds: { ...layout.value.beds, [bedId]: { ...bed, ...to } } })
    return null
  }

  const withOpenings = (roomId: string, shape: RoomShape, openings: Opening[]): PlanLayout => ({ ...layout.value, rooms: { ...layout.value.rooms, [roomId]: { ...shape, openings } } })
  function addOpening(roomId: string, kind: Opening['kind']) {
    const shape = layout.value.rooms[roomId]
    if (!shape) return
    const width = kind === 'door' ? 90 : 120
    const draft: RoomShape = { ...shape, openings: [...shape.openings, { kind, edge: 'n', offset: 0, width }] }
    const index = draft.openings.length - 1
    // The first wall with room for it, starting opposite the beds' heads for a door.
    const walls: Edge[] = kind === 'door' ? ['s', 'n', 'e', 'w'] : ['n', 's', 'w', 'e']
    for (const edge of walls) {
      const length = edge === 'n' || edge === 's' ? shape.w : shape.h
      const at = placeOpening(draft, index, edge, kind === 'door' ? length - 130 : length / 2 - width / 2)
      if (!at) continue
      commit(withOpenings(roomId, shape, [...shape.openings, at]))
      selected.value = { kind: 'opening', id: roomId, index }
      return
    }
    note.value = stopNote(t('plan.editor.notes.wallsFull'))
  }
  function removeOpening(roomId: string, index: number) {
    const shape = layout.value.rooms[roomId]
    if (!shape) return
    commit(withOpenings(roomId, shape, shape.openings.filter((_, i) => i !== index)))
    selected.value = { kind: 'room', id: roomId }
  }
  /** Change a door or window: its wall, place, width or the way it swings. The reason comes back if the wall has no room. */
  function setOpening(roomId: string, index: number, patch: Partial<Opening>): string | null {
    const shape = layout.value.rooms[roomId]
    const o = shape?.openings[index]
    if (!shape || !o) return null
    const wanted = { ...o, ...patch }
    const length = wanted.edge === 'n' || wanted.edge === 's' ? shape.w : shape.h
    if (wanted.width < 40) return t('plan.validation.minCm', { min: 40 })
    if (wanted.width > length - 2 * GRID) return t('plan.editor.notes.wallShorter', { max: length - 2 * GRID })
    const draft: RoomShape = { ...shape, openings: shape.openings.map((x, i) => (i === index ? fitOpening(shape, wanted) : x)) }
    // On another wall it keeps its distance from the corner where it can.
    const at = placeOpening(draft, index, wanted.edge, wanted.offset)
    if (!at) { const text = t('plan.editor.notes.noRoomOnWall'); note.value = stopNote(text); return text }
    if (patch.offset !== undefined && patch.edge === undefined && at.offset !== Math.round(patch.offset / GRID) * GRID && at.offset === o.offset) { note.value = stopNote(t('plan.editor.notes.cornerNote')); return t('plan.editor.notes.corner') }
    commit(withOpenings(roomId, shape, shape.openings.map((x, i) => (i === index ? at : x))))
    return null
  }

  /* ---- what the page shows ---- */
  const unplacedRooms = computed(() => rooms.value.filter((r) => !layout.value.rooms[r.id]))
  const unplacedBeds = computed(() => rooms.value.filter((r) => layout.value.rooms[r.id]).flatMap((r) => r.beds.filter((b) => !b.archived && !layout.value.beds[b.id]).map((b) => ({ room: r, bed: b }))))
  const issues = computed(() => layoutIssues(rooms.value.map((r) => ({
    id: r.id, name: r.name, shape: layout.value.rooms[r.id] ?? null,
    beds: r.beds.filter((b) => !b.archived).map((b) => ({ id: b.id, number: b.number, place: layout.value.beds[b.id] ?? null })),
  })), floorOf(layout.value.rooms)))

  onBeforeUnmount(() => gesture?.cancel())

  return {
    pad, rooms, bedsOf, roomOfBed, layout, dirty, past, future, note, selected, drag, scale, issues, unplacedRooms, unplacedBeds,
    undo, redo, markSaved, discard, commit, select, selectionFor, press, pressWall, pressRotate, onKey, onWheel, fit, zoom,
    turn, turnWholeRoom, unplaceBed, putBed, putRoom, unplaceRoom, arrange, fitToBeds, setRoomSize, setRoomPlace, setBedPlace, addOpening, removeOpening, setOpening, headOf,
  }
}
