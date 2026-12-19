import { describe, expect, it } from 'vitest'

import { estimatedProgress } from '../app/utils/progress'

describe('estimatedProgress', () => {
  it('starts empty and is halfway to the ceiling after one half-life', () => {
    expect(estimatedProgress(0)).toBe(0)
    expect(estimatedProgress(1200)).toBeCloseTo(0.45)
  })

  it('keeps moving but never reaches the ceiling, so only finishing fills the bar', () => {
    expect(estimatedProgress(3000)).toBeGreaterThan(estimatedProgress(2000))
    expect(estimatedProgress(20_000)).toBeLessThan(0.9)
  })
})
