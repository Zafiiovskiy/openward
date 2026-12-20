import { GRID, MIN_ROOM, footprint, type BedsOf, type Edge, type Opening, type PlanLayout, type RoomShape, type Rotation, type WardSetup } from '#shared/types/ward'
import { arrangeRoom, bedIdsByRoom, fitOpening, fitRoomToBeds, floorOf, freeStep, headOf, layoutIssues, layoutOf, moveBed, moveRoom, placeBed, placeOpening, placeRoom, placesIn, resizeRoom, roomsForCheck, stickTo, turnBed, turnRoom, wallAt, type Guide, type Rect, type ResizeStop } from '#shared/utils/plan'
import type { MessageKey } from '#shared/i18n'
import type { PlanPart, PlanSpace } from '~/components/ward/PlanCanvas.vue'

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
/** Whether a move (`moveRoom`, `moveBed`) put the thing exactly where it was asked to go. */
const landsAt = (at: { x: number; y: number } | null, to: { x: number; y: number }) => !!at && at.x === to.x && at.y === to.y
/** Each wall's name for the panel's choices ("Верхня"), as message keys. */
export const WALL_LABEL: Record<Edge, MessageKey> = { n: 'plan.walls.label.n', e: 'plan.walls.label.e', s: 'plan.walls.label.s', w: 'plan.walls.label.w' }

/**
 * The floor plan editor's state and gestures. The layout lives here until "Зберегти"; every
 * change goes through the shared plan rules (`#shared/utils/plan`), so what the editor lets
 * you do is exactly what the server accepts. One finger moves what it touches (or the plan,
 * on empty floor), two fingers zoom (`usePlanPointers`).
 * @param ward the ward as loaded; the editor starts from its rooms and beds
 * @param box the canvas's scroll box, for fitting and zooming about a point
 * @param space the canvas, to find the floor under the pointer
 * @returns the layout and selection, undo history, `dirty` and `markSaved` for "Зберегти", and the canvas's and panel's handlers
 */
export function usePlanEditor(ward: Ref<WardSetup | null | undefined>, box: Ref<HTMLElement | undefined>, space: Ref<PlanSpace | null | undefined>) {
  const rooms = computed(() => (ward.value?.rooms ?? []).filter((r) => !r.archived))
  const bedsOf = computed<BedsOf>(() => bedIdsByRoom({ rooms: rooms.value }))
  const roomOfBed = (bedId: string) => rooms.value.find((r) => r.beds.some((b) => b.id === bedId))
  const nameOf = (roomId: string) => rooms.value.find((r) => r.id === roomId)?.name ?? ''

  const layout = ref<PlanLayout>(layoutOf(ward.value!))
  const note = ref<PlanNote | null>(null)
  const selected = ref<PlanSelection | null>(null)
  const drag = ref<PlanDrag | null>(null)
  const history = useUndoHistory(layout, {
    onRestore: () => {
      const s = selected.value
      // What was selected may be gone from the plan after stepping back.
      if (s && (s.kind === 'bed' ? !layout.value.beds[s.id] : !layout.value.rooms[s.id] || (s.kind === 'opening' && !layout.value.rooms[s.id]!.openings[s.index]))) selected.value = null
      note.value = null
    },
  })
  const { snapshot } = history

  /** Take a new layout as one step that can be undone. The floor follows the rooms. */
  function commit(next: PlanLayout, message?: PlanNote | null) {
    const before = snapshot()
    layout.value = { ...next, floorPlan: floorOf(next.rooms) }
    history.record(before)
    note.value = message ?? null
  }
  const stopNote = (text: string): PlanNote => ({ text, tone: 'stop' })
  const names = (ids: string[]) => ids.map(nameOf).join(', ')

  const viewport = usePlanViewport(box, () => layout.value.floorPlan)
  const { scale, reach } = viewport
  const pointers = usePlanPointers(box, viewport)

  function select(next: PlanSelection | null) {
    selected.value = next
    note.value = null
  }
  const selectionFor = (part: PlanPart, id: string, index?: number): PlanSelection | null =>
    part === 'room' ? { kind: 'room', id } : part === 'bed' ? { kind: 'bed', id } : part === 'opening' ? { kind: 'opening', id, index: index ?? 0 } : null

  /** A press on the canvas: a room, a bed, a door or window, or empty floor. */
  function press(part: PlanPart, id: string, e: PointerEvent, index?: number) {
    if (pointers.down(e) !== 1) return
    if (part !== 'floor') {
      select(selectionFor(part, id, index))
      ;(e.currentTarget as SVGElement | null)?.focus?.({ preventScroll: true })
    }
    if (part === 'floor') pointers.pan(e, () => select(null))
    else if (part === 'room') startMove(e, id, { kind: 'room', id, edges: [] })
    else if (part === 'bed') startMove(e, id, { kind: 'bed', id, edges: [] })
    else startMove(e, id, { kind: 'opening', id, edges: [], index: index ?? 0 })
  }
  /** A press on a wall or corner of the selected room: drag to resize. */
  function pressWall(id: string, edges: Edge[], e: PointerEvent) {
    const count = pointers.down(e)
    if (count === 0 || count === 2) return
    startMove(e, id, { kind: 'wall', id, edges })
  }

  /** A press just outside a corner of the selected room or bed: drag round to turn it. */
  function pressRotate(kind: 'room' | 'bed', id: string, e: PointerEvent) {
    const count = pointers.down(e)
    if (count === 0 || count === 2) return
    startRotate(e, kind, id)
  }

  function startMove(e: PointerEvent, id: string, what: { kind: PlanDrag['kind']; id: string; edges: Edge[]; index?: number }) {
    const before = snapshot()
    const origin = JSON.parse(before) as PlanLayout
    const room = what.kind === 'bed' ? roomOfBed(id) : rooms.value.find((r) => r.id === id)
    const shape = room ? origin.rooms[room.id] : null
    if (!room || !shape) return
    const k = scale.value
    const others = placesIn(origin, bedsOf.value, room.id, id)
    const bed = what.kind === 'bed' ? origin.beds[id] : null
    const ghost: Rect | null = what.kind === 'room' ? { x: shape.x, y: shape.y, w: shape.w, h: shape.h } : bed ? { ...footprint(bed), x: shape.x + bed.x, y: shape.y + bed.y } : null
    /** While dragging the floor only grows, so the canvas doesn't shrink under the pointer. */
    const withFloor = (l: PlanLayout): PlanLayout => { const f = floorOf(l.rooms); return { ...l, floorPlan: { width: Math.max(origin.floorPlan.width, f.width), height: Math.max(origin.floorPlan.height, f.height) } } }
    const show = (guides: Guide[], blocked: string[] = []) => { drag.value = { kind: what.kind, id, ghost, guides, blocked, edges: what.edges } }

    pointers.track(e, {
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
          for (const edge of what.edges) {
            const wall = edge === 'e' ? shape.x + shape.w + cm.x : edge === 'w' ? shape.x + cm.x : edge === 's' ? shape.y + shape.h + cm.y : shape.y + cm.y
            const result = resizeRoom(next, bedsOf.value, id, edge, stickTo(origin.rooms, id, edge, wall, reach()))
            next = result.layout
            stop = stop ?? result.stop
          }
          layout.value = withFloor(next)
          note.value = stop ? stopNote(wallStop(stop)) : null
          const now = next.rooms[id]!
          show(guidesNear(now, id, next))
        } else if (what.kind === 'opening') {
          const p = space.value?.toFloor(ev.clientX, ev.clientY)
          if (!p) return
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
        history.record(before)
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
    if (!room || !shape || (kind === 'bed' && !bed)) return
    const f = bed ? footprint(bed) : null
    const middle = f ? { x: shape.x + f.x + f.w / 2, y: shape.y + f.y + f.h / 2 } : { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 }
    const c = space.value?.toScreen(middle.x, middle.y)
    if (!c) return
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
    pointers.track(e, {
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
        history.record(before)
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
      const to = freeStep(shape, dx, dy, (p) => landsAt(moveRoom(layout.value.rooms, s.id, p, 0), p))
      if (to) return commit({ ...layout.value, rooms: { ...layout.value.rooms, [s.id]: { ...shape, ...to } } })
      const way = moveRoom(layout.value.rooms, s.id, { x: shape.x + Math.sign(dx) * GRID, y: shape.y + Math.sign(dy) * GRID }, 0)
      note.value = stopNote(way.blockedBy.length ? t('plan.editor.notes.roomNext', { others: names(way.blockedBy) }) : t('plan.editor.notes.floorEdge'))
    } else if (s.kind === 'bed') {
      const room = roomOfBed(s.id)
      const bed = layout.value.beds[s.id]
      const shape = room && layout.value.rooms[room.id]
      if (!room || !bed || !shape) return
      const others = placesIn(layout.value, bedsOf.value, room.id, s.id)
      const to = freeStep(bed, dx, dy, (p) => landsAt(moveBed(shape, others, bed, p, 0), p))
      if (to) return commit({ ...layout.value, beds: { ...layout.value.beds, [s.id]: { ...bed, ...to } } })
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
    if (mod && (e.key === 'z' || e.key === 'я')) { e.preventDefault(); return e.shiftKey ? history.redo() : history.undo() }
    if (e.key === 'Escape') { if (!pointers.cancel()) select(null); return }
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
    const others = placesIn(layout.value, bedsOf.value, room.id, bedId)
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
  const issues = computed(() => layoutIssues(roomsForCheck({ rooms: rooms.value }, layout.value), floorOf(layout.value.rooms)))

  return {
    pad: viewport.pad, rooms, bedsOf, roomOfBed, layout, dirty: history.dirty, canUndo: history.canUndo, canRedo: history.canRedo, note, selected, drag, scale, issues, unplacedRooms, unplacedBeds,
    undo: history.undo, redo: history.redo, markSaved: history.markSaved, discard: history.discard, commit, select, selectionFor, press, pressWall, pressRotate, onKey, onWheel: viewport.onWheel, fit: viewport.fit, zoom: viewport.zoom,
    turn, turnWholeRoom, unplaceBed, putBed, putRoom, unplaceRoom, arrange, fitToBeds, setRoomSize, setRoomPlace, setBedPlace, addOpening, removeOpening, setOpening, headOf,
  }
}
