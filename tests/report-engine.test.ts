import { describe, expect, it } from 'vitest'
import type { Cell } from '#shared/types/reports'
import { describeFilter } from '#shared/utils/reports'
import type { Column } from '../server/services/reports/columns'
import { matches, reportSummary, tabulate } from '../server/services/reports/engine'
import { stayDaysInPeriod } from '../server/services/reports/sources/stays'

interface Row { drug: string; ward: string; quantity: number; tags: string[] }
const column = (key: keyof Row, kind: Column<Row>['kind'], extra: Partial<Column<Row>> = {}): Column<Row> =>
  ({ key, label: key, group: 'g', kind, raw: (r) => r[key], cell: (r) => r[key] as Cell, ...extra })
const drug = column('drug', 'text')
const ward = column('ward', 'text', { options: [{ value: 'a', label: 'Онкологія' }, { value: 'b', label: 'Хірургія' }] })
const quantity = column('quantity', 'number', { summable: true })
const byKey = new Map([drug, ward, quantity].map((c) => [c.key, c]))
const rows: Row[] = [
  { drug: 'Цефтріаксон', ward: 'a', quantity: 2, tags: [] },
  { drug: 'Амікацин', ward: 'b', quantity: 1, tags: ['x'] },
  { drug: 'Цефтріаксон', ward: 'b', quantity: 3, tags: [] },
  { drug: 'Амікацин', ward: 'a', quantity: 0.5, tags: [] },
]

describe('report engine', () => {
  it('filters with the operators of field conditions: numbers by size, choices by value, lists by any item', () => {
    expect(matches({ column: 'q', op: 'gte', value: '2' }, 10)).toBe(true)
    expect(matches({ column: 'q', op: 'gt', value: '2' }, 2)).toBe(false)
    expect(matches({ column: 'w', op: 'in', value: ['a', 'c'] }, 'a')).toBe(true)
    expect(matches({ column: 'w', op: 'notIn', value: ['a'] }, 'a')).toBe(false)
    expect(matches({ column: 't', op: 'eq', value: 'x' }, ['y', 'x'])).toBe(true)
    expect(matches({ column: 'd', op: 'lt', value: '2026-12-01' }, '2026-11-30')).toBe(true)
    expect(matches({ column: 'e', op: 'empty' }, null)).toBe(true)
    expect(matches({ column: 'e', op: 'notEmpty' }, 0)).toBe(true)
  })

  it('groups in alphabetical order with counts and sums that add up to the totals', () => {
    const table = tabulate(rows, { byKey, columns: [quantity], filters: [], group: drug })
    expect(table.shown.map((c) => c.key)).toEqual(['quantity', 'drug'])
    expect(table.groups).toEqual([
      { value: 'Амікацин', count: 2, totals: { quantity: 1.5 } },
      { value: 'Цефтріаксон', count: 2, totals: { quantity: 5 } },
    ])
    expect(table.totals).toEqual({ quantity: 6.5 })
  })

  it('applies every filter before grouping and summing', () => {
    const table = tabulate(rows, { byKey, columns: [drug, quantity], filters: [{ column: 'ward', op: 'eq', value: 'b' }, { column: 'quantity', op: 'gt', value: '1' }], group: undefined })
    expect(table.rows).toEqual([{ drug: 'Цефтріаксон', quantity: 3 }])
    expect(table.groups).toEqual([])
    expect(table.totals).toEqual({ quantity: 3 })
  })

  it('writes filters and the period the same way on the page and in the summary', () => {
    expect(describeFilter({ column: 'ward', op: 'in', value: ['a', 'b'] }, ward)).toBe('ward одне з Онкологія, Хірургія')
    expect(describeFilter({ column: 'gone', op: 'notEmpty' })).toBe('gone заповнено')
    const summary = reportSummary({ sourceLabel: 'Списання', period: { from: '2026-11-01', to: '2026-11-30', fromTime: '08:00', toTime: '20:00' }, group: drug, filters: [{ column: 'ward', op: 'eq', value: 'a' }], byKey, skipped: ['stay.old'] })
    expect(summary).toBe('Що: списання. Період: 01.11.2026 08:00 – 30.11.2026 20:00. Групування: drug. Фільтри: ward = Онкологія. Пропущено поля в архіві: stay.old.')
  })

  it('counts a stay’s days to its discharge, the period’s end or now, whichever comes first', () => {
    const admitted = '2026-11-10T10:00:00.000Z'
    const periodEnd = '2026-12-01T00:00:00.000Z'
    expect(stayDaysInPeriod(admitted, null, periodEnd, new Date('2026-12-20T00:00:00Z'))).toBe(20)
    expect(stayDaysInPeriod(admitted, '2026-11-15T10:00:00.000Z', periodEnd, new Date('2026-12-20T00:00:00Z'))).toBe(5)
    expect(stayDaysInPeriod(admitted, null, periodEnd, new Date('2026-11-13T10:00:00Z'))).toBe(3)
  })
})
