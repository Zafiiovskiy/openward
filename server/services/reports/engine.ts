import { intlLocale, t } from '#shared/i18n'
import { evaluate } from '#shared/fields/engine'
import type { Condition, FieldValues } from '#shared/fields/types'
import type { ReportDefinition, ReportFilter, ReportPeriod } from '#shared/schemas/reports'
import type { Cell, ReportColumn, ReportResult } from '#shared/types/reports'
import { formatPeriod } from '#shared/utils/dates'
import { describeFilter } from '#shared/utils/reports'
import { ValidationError } from '../errors'
import type { Column } from './columns'

/*
 * The part of a report that needs no database: checking a definition against its source's
 * columns, filtering, grouping, sums and the summary in words.
 */

/**
 * Does a row's stored value pass a filter: the same engine and operators as a field's conditions.
 * Values compare as the column stores them (an option's value, "true"/"false"); numbers and dates
 * also compare by size.
 */
export function matches(f: ReportFilter, value: unknown): boolean {
  const numeric = typeof value === 'number'
  const asStored = (x: unknown) => (numeric && x !== '' && !Number.isNaN(Number(x)) ? Number(x) : String(x))
  const stored = Array.isArray(value) ? value.map(String) : value === null || value === undefined ? null : numeric ? value : String(value)
  const target = Array.isArray(f.value) ? f.value.map(asStored) : f.value === undefined ? true : asStored(f.value)
  return evaluate({ field: 'v', [f.op]: target } as Condition, { v: stored as FieldValues[string] })
}

/**
 * Check a definition against its source's columns, the same for running, saving and the app:
 * a column, a grouping or a filter that the source doesn't have is refused (a typo must not give
 * every row back), and so is a choice that isn't one of the column's options.
 * @param archived keys of archived fields' columns: only skipped, a saved report may name them
 * @param sourceLabel the source in the reader's words, for the messages
 * @throws ValidationError 422 (`unknown_column`, `option`)
 */
export function checkDefinition(def: ReportDefinition, byKey: Map<string, Column<never>>, archived: Set<string>, sourceLabel: string) {
  const errors: ConstructorParameters<typeof ValidationError>[0] = []
  const unknown = (key: string) => !byKey.has(key) && !archived.has(key)
  const unknownColumn = (field: string, key: string) => errors.push({ field, code: 'unknown_column', message: t('reports.errors.unknownColumn', { key, source: sourceLabel }) })
  for (const [i, key] of def.columns.entries()) if (unknown(key)) unknownColumn(`definition.columns.${i}`, key)
  if (def.groupBy && unknown(def.groupBy)) unknownColumn('definition.groupBy', def.groupBy)
  for (const [i, f] of def.filters.entries()) {
    const c = byKey.get(f.column)
    if (!c) { if (unknown(f.column)) unknownColumn(`definition.filters.${i}.column`, f.column); continue }
    const values = f.value === undefined ? [] : Array.isArray(f.value) ? f.value : [f.value]
    const bad = c.options ? values.map(String).filter((v) => !c.options!.some((o) => o.value === v)) : []
    if (bad.length) errors.push({ field: `definition.filters.${i}.value`, code: 'option', message: t('reports.errors.filterOption', { column: c.label, value: bad.join(', ') }), allowed: c.options })
  }
  if (errors.length) throw new ValidationError(errors)
}

/** Sums of the summable columns over some rows; cells that aren't numbers count as nothing. */
export function sumRows(columns: Pick<ReportColumn, 'key' | 'summable'>[], rows: Record<string, Cell>[]): Record<string, number> {
  return Object.fromEntries(columns.filter((c) => c.summable).map((c) => [c.key, rows.reduce((s, r) => s + (typeof r[c.key] === 'number' ? (r[c.key] as number) : 0), 0)]))
}

/** What `tabulate` works with: the source's columns by key, the ones asked for, and how to filter and group. */
export interface TableSpec<Row> {
  byKey: Map<string, Column<Row>>
  columns: Column<Row>[]
  filters: ReportFilter[]
  group?: Column<Row>
}

/**
 * Turn a source's rows into a report's table: filtered, sorted by the grouping column (in the
 * reader's alphabet), as cells, with totals and one entry per group with its count and sums.
 * A grouping column that isn't shown is added at the end, so each row says its group.
 */
export function tabulate<Row>(source: Row[], { byKey, columns, filters, group }: TableSpec<Row>): Pick<ReportResult, 'rows' | 'totals' | 'groups'> & { shown: Column<Row>[] } {
  let rows = source
  for (const f of filters) {
    const c = byKey.get(f.column)
    if (c) rows = rows.filter((r) => matches(f, c.raw(r)))
  }
  if (group) rows = [...rows].sort((a, b) => String(group.cell(a) ?? '').localeCompare(String(group.cell(b) ?? ''), intlLocale()))

  const shown = [...columns, ...(group && !columns.includes(group) ? [group] : [])]
  const out = rows.map((r) => Object.fromEntries(shown.map((c) => [c.key, c.cell(r)])) as Record<string, Cell>)
  const groups: ReportResult['groups'] = []
  if (group) {
    for (const row of out) {
      const value = row[group.key] ?? null
      const last = groups.at(-1)
      if (last && last.value === value) last.count++
      else groups.push({ value, count: 1, totals: {} })
    }
    let at = 0
    for (const g of groups) { g.totals = sumRows(columns, out.slice(at, at + g.count)); at += g.count }
  }
  return { shown, rows: out, totals: sumRows(columns, out), groups }
}

/**
 * What was asked, in plain words: the source, the period, the grouping, the filters and any
 * columns of archived fields that were skipped.
 */
export function reportSummary(a: {
  sourceLabel: string
  period: ReportPeriod
  group?: Pick<ReportColumn, 'label'>
  filters: ReportFilter[]
  byKey: Map<string, Pick<ReportColumn, 'label' | 'options'>>
  skipped: string[]
}): string {
  const { from, to, fromTime, toTime } = a.period
  const filters = a.filters.map((f) => describeFilter(f, a.byKey.get(f.column)))
  return [
    t('reports.summary.what', { source: a.sourceLabel.toLowerCase() }),
    t('reports.summary.period', { period: formatPeriod(from, to, fromTime, toTime) }),
    a.group ? t('reports.summary.grouping', { column: a.group.label }) : t('reports.summary.noGrouping'),
    filters.length ? t('reports.summary.filters', { filters: filters.join('; ') }) : t('reports.summary.noFilters'),
    a.skipped.length ? t('reports.summary.skipped', { list: a.skipped.join(', ') }) : '',
  ].filter(Boolean).join(' ')
}
