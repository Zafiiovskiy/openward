import { computed, ref, type Ref } from 'vue'

/**
 * Undo and redo for a value edited in steps, and whether it differs from what was last saved.
 * Steps are kept as JSON, so the value must be plain data.
 * @param state the value being edited; undo and redo write to it
 * @param options `limit`: how many steps back are kept; `onRestore`: runs after undo, redo or discard changed the value
 * @returns `snapshot` (the value as JSON now), `record` (keep a step), `undo`, `redo`, `markSaved`, `discard`, `dirty`, `canUndo`, `canRedo`
 */
export function useUndoHistory<T>(state: Ref<T>, options: { limit?: number; onRestore?: () => void } = {}) {
  const limit = options.limit ?? 50
  const snapshot = () => JSON.stringify(state.value)
  const past = ref<string[]>([])
  const future = ref<string[]>([])
  const saved = ref(snapshot())

  function restore(json: string) {
    state.value = JSON.parse(json) as T
    options.onRestore?.()
  }
  /**
   * Keep `before` as a step to go back to, if the value has changed since. A new step clears redo.
   * @param before a `snapshot()` taken before the change
   */
  function record(before: string) {
    if (snapshot() === before) return
    past.value = [...past.value.slice(-(limit - 1)), before]
    future.value = []
  }
  function undo() {
    const prev = past.value.pop()
    if (prev === undefined) return
    future.value.push(snapshot())
    restore(prev)
  }
  function redo() {
    const next = future.value.pop()
    if (next === undefined) return
    past.value.push(snapshot())
    restore(next)
  }
  function markSaved() { saved.value = snapshot() }
  /** Back to what was last saved, with no steps to undo or redo. */
  function discard() {
    restore(saved.value)
    past.value = []
    future.value = []
  }

  return {
    snapshot, record, undo, redo, markSaved, discard,
    dirty: computed(() => snapshot() !== saved.value),
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
  }
}
