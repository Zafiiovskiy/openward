import { describe, expect, it } from 'vitest'

import { nextSort, pageWindow, sortGetter, sortRows } from '../app/utils/table'

describe('nextSort', () => {
  it('goes descending, ascending, then back to the list order', () => {
    const first = nextSort(null, 'name')
    expect(first).toEqual({ key: 'name', dir: 'desc' })
    const second = nextSort(first, 'name')
    expect(second).toEqual({ key: 'name', dir: 'asc' })
    expect(nextSort(second, 'name')).toBeNull()
  })

  it('starts descending again on another column', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'bed')).toEqual({ key: 'bed', dir: 'desc' })
  })
})

describe('sortGetter', () => {
  it('sorts by sort, else by value; never an action column or one turned off', () => {
    expect(sortGetter({ key: 'a', label: 'A', value: () => 1 })).not.toBeNull()
    expect(sortGetter({ key: 'a', label: 'A', sort: () => 1 })).not.toBeNull()
    expect(sortGetter({ key: 'a', label: 'A' })).toBeNull()
    expect(sortGetter({ key: 'a', label: 'A', value: () => 1, sort: false })).toBeNull()
    expect(sortGetter({ key: 'a', label: 'A', value: () => 1, srOnly: true })).toBeNull()
  })
})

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

describe('pageWindow', () => {
  it('shows every page when there are few', () => {
    expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('shows the ends and the neighbours, with gaps between', () => {
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 5, null, 20])
    expect(pageWindow(10, 20)).toEqual([1, null, 9, 10, 11, null, 20])
    expect(pageWindow(20, 20)).toEqual([1, null, 16, 17, 18, 19, 20])
  })

  it('keeps the same number of buttons wherever the current page is', () => {
    expect(pageWindow(5, 9)).toEqual([1, null, 4, 5, 6, null, 9])
    expect(pageWindow(4, 9)).toEqual([1, 2, 3, 4, 5, null, 9])
  })
})
