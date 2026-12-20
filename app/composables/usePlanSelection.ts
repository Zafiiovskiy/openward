import type { usePlanEditor } from './usePlanEditor'

/** The floor plan editor, as its overlay and inspector take it. */
export type PlanEditor = ReturnType<typeof usePlanEditor>

/**
 * What the editor's selection is, read from the plan: the room (a door or window counts as its
 * room), the bed with its room, or the door or window.
 * @returns `roomId`, `room`, `shape` (the room's on the plan), `bed` (with its place and room's shape), `opening` (with its index)
 */
export function usePlanSelection(editor: Pick<PlanEditor, 'selected' | 'rooms' | 'layout' | 'roomOfBed'>) {
  const { selected, rooms, layout } = editor
  const roomId = computed(() => (selected.value && selected.value.kind !== 'bed' ? selected.value.id : null))
  const room = computed(() => rooms.value.find((r) => r.id === roomId.value))
  const shape = computed(() => (roomId.value ? layout.value.rooms[roomId.value] ?? null : null))
  const bed = computed(() => {
    const s = selected.value
    if (s?.kind !== 'bed') return undefined
    const of = editor.roomOfBed(s.id)
    const found = of?.beds.find((b) => b.id === s.id)
    const place = layout.value.beds[s.id]
    return of && found && place ? { room: of, bed: found, place, shape: layout.value.rooms[of.id]! } : undefined
  })
  const opening = computed(() => {
    const s = selected.value
    if (s?.kind !== 'opening' || !shape.value) return undefined
    const o = shape.value.openings[s.index]
    return o ? { index: s.index, o } : undefined
  })
  return { roomId, room, shape, bed, opening }
}
