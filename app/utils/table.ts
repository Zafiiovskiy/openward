/** What a column sorts by: a number, a date (ISO strings sort as text), or words. */
export type SortValue = string | number | boolean | null | undefined

/** A column of <UiDataTable>. `value` gives plain text; a `#cell-<key>` slot overrides it. */
export interface Column<Row> {
  key: string
  label: string
  value?: (row: Row) => string | number | null | undefined
  /**
   * What a click on the header sorts by. Without it the column sorts by `value`; a column with
   * neither (only a slot) or `false` doesn't sort. Give it whenever `value` is text made for
   * reading ("20.12.2026", "2 амп."): the date or the number itself sorts properly.
   */
  sort?: ((row: Row) => SortValue) | false
  align?: 'left' | 'right'
  /** CSS width of the column, e.g. '88px' or '30%'. */
  width?: string
  class?: string
  /** Header text for screen readers only (e.g. an actions column). */
  srOnly?: boolean
}

/** Typed helper so a page declares its columns once against its row type. */
export const defineColumns = <Row>(columns: Column<Row>[]): Column<Row>[] => columns

export type SortDir = 'desc' | 'asc'
/** The column a table is sorted by; null in its place means the list's own order. */
export interface TableSort { key: string; dir: SortDir }

/** A header click: first descending, then ascending, then back to the list's own order. */
export const nextSort = (current: TableSort | null, key: string): TableSort | null => {
  if (current?.key !== key) return { key, dir: 'desc' }
  return current.dir === 'desc' ? { key, dir: 'asc' } : null
}

/** How a column reads its sort value, or null when it doesn't sort. */
export const sortGetter = <Row>(column: Column<Row>): ((row: Row) => SortValue) | null => {
  if (column.srOnly || column.sort === false) return null
  return column.sort ?? column.value ?? null
}

const blank = (v: SortValue) => v === null || v === undefined || v === '' || v === '—'

/**
 * Rows in the column's order, a new array; equal values keep the list's own order. Empty values
 * ("—", nothing) go last in both directions, so the rows that have something stay on top.
 */
export const sortRows = <Row>(rows: readonly Row[], get: (row: Row) => SortValue, dir: SortDir, locale?: string): Row[] => {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  const sign = dir === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, v: get(row) }))
    .sort((a, b) => {
      const ea = blank(a.v)
      const eb = blank(b.v)
      if (ea || eb) return ea === eb ? a.index - b.index : ea ? 1 : -1
      const by = typeof a.v === 'number' && typeof b.v === 'number'
        ? a.v - b.v
        : typeof a.v === 'boolean' && typeof b.v === 'boolean'
          ? Number(a.v) - Number(b.v)
          : collator.compare(String(a.v), String(b.v))
      return by === 0 ? a.index - b.index : by * sign
    })
    .map((x) => x.row)
}

/**
 * Page buttons to show: the first, the last, and the current one with its neighbours; null is a gap.
 * @example pageWindow(9, 20) // [1, null, 8, 9, 10, null, 20]
 */
export const pageWindow = (page: number, count: number): (number | null)[] => {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1)
  const near = new Set([1, count, page - 1, page, page + 1].filter((p) => p >= 1 && p <= count))
  if (page <= 4) [2, 3, 4, 5].forEach((p) => near.add(p))
  if (page >= count - 3) [count - 4, count - 3, count - 2, count - 1].forEach((p) => near.add(p))
  const sorted = [...near].sort((a, b) => a - b)
  const out: (number | null)[] = []
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1]! > 1) out.push(null)
    out.push(p)
  })
  return out
}
