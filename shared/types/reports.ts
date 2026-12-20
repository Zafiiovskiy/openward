import type { ReportDefinition, ReportSource } from '../schemas/reports'

export type CellKind = 'text' | 'number' | 'date' | 'datetime'
export type Cell = string | number | null

/** A column a report can show, in the words of its object and the clinic's fields. */
export interface ReportColumn {
  key: string
  label: string
  /** The object it belongs to: Списання, Пацієнт, Перебування, Препарат, Рух. */
  group: string
  kind: CellKind
  /** Choices for filtering (select fields, yes/no). */
  options?: { value: string; label: string }[]
  /** Numbers that add up in totals. */
  summable?: boolean
}

export interface ReportSourceInfo { key: ReportSource; label: string; description: string; columns: ReportColumn[] }

export interface SavedReport {
  id: string
  name: string
  definition: ReportDefinition
  /** Built-in reports can be run and copied, not changed. */
  builtIn: boolean
  updatedAt: string | null
}

export interface ReportResult {
  name: string
  from: string
  to: string
  /** "HH:MM", local; 00:00 to 23:59 is whole days. */
  fromTime: string
  toTime: string
  generatedAt: string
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
