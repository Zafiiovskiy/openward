import { t } from '#shared/i18n'
import type { Option } from '#shared/types/common'
import { computeValue, formatValue } from '#shared/fields/engine'
import { FIELD_TYPE_TRAITS, isChoice, type FieldDef, type FieldObject, type FieldValues } from '#shared/fields/types'
import type { ReportPeriod } from '#shared/schemas/reports'
import type { Cell, ReportColumn } from '#shared/types/reports'
import type { periodRange } from '#shared/utils/dates'
import type { Db } from '../../db/client'

/** A column with how it reads a row: `raw` is what filters compare, `cell` what the report shows. */
export interface Column<Row> extends ReportColumn {
  /** The stored value (an option's value, not its label). */
  raw: (row: Row) => unknown
  cell: (row: Row) => Cell
}

export const col = <Row>(c: Column<Row>) => c

/** A column as the catalog and the results send it. */
export const strip = <Row>({ raw: _r, cell: _c, ...c }: Column<Row>): ReportColumn => c

/** The period as instants: from the start of its first minute to the end of its last, in the ward's local time. */
export type Bounds = ReturnType<typeof periodRange>

/** What a source's columns depend on. */
export interface ColumnContext {
  defs: FieldDef[]
  /** The ward's stay statuses as choices, by key. */
  statuses: Option[]
  /** Set when a report runs, so headers can name its dates; absent in the catalog. */
  period?: ReportPeriod
  /** The local day computed fields are worked out for. */
  today: string
}

/**
 * What one row of a report is: its columns, how its rows are read for a period, and the columns
 * a new report starts with. Every source in `REPORT_SOURCES` has one in `SOURCES`.
 */
export interface ReportSourceDef<Row> {
  /** What one row is, in English, for the agents' tool description (people read `reports.sources.<key>`). */
  about: string
  columns: (ctx: ColumnContext) => Column<Row>[]
  rows: (db: Db, bounds: Bounds, now: Date) => Promise<Row[]>
  defaultColumns: string[]
}

/** A source with its row type hidden: its rows only ever meet its own columns. */
export type AnySource = ReportSourceDef<never>
export const defineSource = <Row>(source: ReportSourceDef<Row>): AnySource => source as unknown as AnySource

/** How each object's fields are named in column keys: an admission's are `stay.<key>`. */
export const FIELD_PREFIX: Record<FieldObject, 'patient' | 'stay' | 'drug'> = { patient: 'patient', admission: 'stay', drug: 'drug' }

/** The object a column belongs to, in the reader's language. */
export const groupText = (key: 'dose' | 'patient' | 'stay' | 'drug' | 'movement') => t(`reports.groups.${key}`)

/** Choices for a yes-or-no column, in the reader's language. */
export const yesNo = () => [{ value: 'true', label: t('reports.yes') }, { value: 'false', label: t('reports.no') }]

/**
 * Columns for one object's fields (archived ones left out), so a new field is reportable at once.
 * @param pick reads that object's values from a row
 */
export function fieldColumns<Row>(ctx: ColumnContext, object: FieldObject, pick: (row: Row) => FieldValues): Column<Row>[] {
  const prefix = FIELD_PREFIX[object]
  return ctx.defs.filter((d) => d.object === object && !d.archived).map((d) => col<Row>({
    key: `${prefix}.${d.key}`, label: d.label, group: groupText(prefix),
    kind: FIELD_TYPE_TRAITS[d.type].cell,
    options: isChoice(d.type)
      ? d.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label }))
      : d.type === 'boolean' ? yesNo() : undefined,
    raw: (r) => {
      const values = pick(r)
      if (d.type === 'computed') return computeValue(d, values, ctx.today)
      const v = values[d.key]
      return typeof v === 'boolean' ? String(v) : v
    },
    cell: (r) => {
      const values = pick(r)
      if (d.type === 'number') return typeof values[d.key] === 'number' ? (values[d.key] as number) : null
      if (d.type === 'computed') return computeValue(d, values, ctx.today)
      if (d.type === 'date') return (values[d.key] as string | null) ?? null
      const shown = formatValue(d, values, ctx.today)
      return shown === '—' ? null : shown
    },
  }))
}
