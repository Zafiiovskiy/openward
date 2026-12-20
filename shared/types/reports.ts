import type { ReportDefinition, ReportSource } from '../schemas/reports'
import type { Option } from './common'

/** How a column's cells read: a date is YYYY-MM-DD, a datetime an ISO instant (UTC). */
export type CellKind = 'text' | 'number' | 'date' | 'datetime'
export type Cell = string | number | null

/** A column a report can show, in the words of its object and the clinic's fields. */
export interface ReportColumn {
  key: string
  label: string
  /** In a report's result: the grouping column, added so each row says its group, though the report doesn't show it as a column. */
  groupOnly?: boolean
  /** The object it belongs to: Списання, Пацієнт, Перебування, Препарат, Рух. */
  group: string
  kind: CellKind
  /** Choices for filtering (select fields, yes/no). */
  options?: Option[]
  /** Numbers that add up in totals. */
  summable?: boolean
}

/** What a report can read, in words, with the columns it offers and those a new report starts with. */
export interface ReportSourceInfo { key: ReportSource; label: string; description: string; columns: ReportColumn[]; defaultColumns: string[] }

/** A report saved by the ward, or a built-in one (id `builtin:…`). */
export interface SavedReport {
  id: string
  name: string
  definition: ReportDefinition
  /** Built-in reports can be run and copied, not changed. */
  builtIn: boolean
  /** Taken off the list; listed only when asked for archived reports, and can be restored. */
  archived: boolean
  updatedAt: string | null
}

/** A report run for a period. */
export interface ReportResult {
  name: string
  from: string
  to: string
  /** "HH:MM", local; 00:00 to 23:59 is whole days. */
  fromTime: string
  toTime: string
  generatedAt: string
  /** The column the rows are grouped by, or null. */
  groupBy: string | null
  columns: ReportColumn[]
  rows: Record<string, Cell>[]
  /** How many rows the report has (also when the rows are left out). */
  count: number
  /** Sums of summable columns over all rows. */
  totals: Record<string, number>
  /** With groupBy: one entry per value of that column, in order, with its row count and sums. */
  groups: { value: Cell; count: number; totals: Record<string, number> }[]
  /** The ward's time zone: datetime cells are ISO instants (UTC); the period is in this zone. */
  timeZone: string
  /** Plain words for what was asked: fields, grouping and filters. */
  summary: string
}
