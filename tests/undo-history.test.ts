import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useUndoHistory } from '../app/composables/useUndoHistory'

/** A value changed the way the plan editor changes its layout: snapshot, change, record. */
function setup(limit?: number) {
  const state = ref({ n: 0 })
  let restored = 0
  const history = useUndoHistory(state, { limit, onRestore: () => { restored++ } })
  const step = (n: number) => { const before = history.snapshot(); state.value = { n }; history.record(before) }
  return { state, history, step, restored: () => restored }
}

describe('undo history', () => {
  it('steps back and forward, and a new step clears what could be redone', () => {
    const { state, history, step } = setup()
    step(1)
    step(2)
    history.undo()
    expect(state.value.n).toBe(1)
    history.redo()
    expect(state.value.n).toBe(2)
    history.undo()
    step(5)
    expect(history.canRedo.value).toBe(false)
    history.undo()
    expect(state.value.n).toBe(1)
  })

  it('keeps no step for a change that changed nothing', () => {
    const { history, step } = setup()
    step(0)
    expect(history.canUndo.value).toBe(false)
  })

  it('keeps only the last steps up to its limit', () => {
    const { state, history, step } = setup(3)
    for (let n = 1; n <= 5; n++) step(n)
    while (history.canUndo.value) history.undo()
    expect(state.value.n).toBe(2)
  })

  it('knows when the value differs from the last save, and discards back to it', () => {
    const { state, history, step, restored } = setup()
    step(1)
    history.markSaved()
    expect(history.dirty.value).toBe(false)
    step(2)
    step(3)
    expect(history.dirty.value).toBe(true)
    history.discard()
    expect(state.value.n).toBe(1)
    expect(history.dirty.value).toBe(false)
    expect(history.canUndo.value).toBe(false)
    expect(restored()).toBe(1)
  })
})
