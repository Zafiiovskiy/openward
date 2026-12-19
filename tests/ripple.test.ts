import { describe, expect, it } from 'vitest'

import { rippleGeometry } from '../app/utils/ripple'

const box = { left: 100, top: 50, width: 120, height: 48, borderLeft: 1, borderTop: 1 }

describe('rippleGeometry', () => {
  it('starts where the element was pressed, measured from inside its border', () => {
    const ripple = rippleGeometry(box, { x: 110, y: 74 })
    expect(ripple.x).toBe(9)
    expect(ripple.y).toBe(23)
  })

  it('grows far enough for its solid part to reach the farthest corner', () => {
    const ripple = rippleGeometry(box, { x: 110, y: 74 })
    expect(ripple.size * 0.75).toBeGreaterThanOrEqual(Math.hypot(110, 24))
  })

  it('starts in the middle for a key press', () => {
    const ripple = rippleGeometry(box)
    expect(ripple.x).toBe(59)
    expect(ripple.y).toBe(23)
  })

  it('keeps a press reported outside the element on its edge', () => {
    const ripple = rippleGeometry(box, { x: 90, y: 500 })
    expect(ripple.x).toBe(-1)
    expect(ripple.y).toBe(47)
  })
})
