import { describe, expect, it } from 'vitest'
import { bedCode } from '../shared/utils/beds'

describe('bedCode', () => {
  it('takes the room number from anywhere in the name', () => {
    expect(bedCode('Палата 506', 1)).toBe('506-1')
    expect(bedCode('Палата 505 (мама+дитина)', 2)).toBe('505-2')
    expect(bedCode('Мама+дитина, палата 505', 1)).toBe('505-1')
    expect(bedCode('Бокс 3А', 1)).toBe('3А-1')
    expect(bedCode('Ізолятор (№7)', 1)).toBe('№7-1')
  })
  it('falls back to the last word', () => {
    expect(bedCode('Денний стаціонар', 4)).toBe('стаціонар-4')
    expect(bedCode('Ізолятор', 1)).toBe('Ізолятор-1')
  })
})
