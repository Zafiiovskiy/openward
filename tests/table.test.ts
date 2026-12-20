import { describe, expect, it } from 'vitest'

import { sortRows } from '../app/utils/table'

describe('sortRows', () => {
  const rows = [{ n: 'Палата 10' }, { n: 'Палата 2' }, { n: '—' }, { n: 'палата 1' }]
  const get = (r: { n: string }) => r.n

  it('compares words naturally, numbers as numbers, ignoring case', () => {
    expect(sortRows(rows, get, 'asc', 'uk').map(get)).toEqual(['палата 1', 'Палата 2', 'Палата 10', '—'])
    expect(sortRows(rows, get, 'desc', 'uk').map(get)).toEqual(['Палата 10', 'Палата 2', 'палата 1', '—'])
  })

  it('keeps empty values last and equal values in the list order, without touching the list', () => {
    const items = [{ id: 'a', v: 2 }, { id: 'b', v: null }, { id: 'c', v: 2 }, { id: 'd', v: 5 }]
    expect(sortRows(items, (r) => r.v, 'desc').map((r) => r.id)).toEqual(['d', 'a', 'c', 'b'])
    expect(sortRows(items, (r) => r.v, 'asc').map((r) => r.id)).toEqual(['a', 'c', 'd', 'b'])
    expect(items.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
