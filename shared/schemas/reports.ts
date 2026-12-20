import { z } from 'zod'
import { CONDITION_OPS } from '../fields/types'
import { msg } from '../zod'
import { DAY_END, DAY_MS, DAY_START } from '../utils/dates'
import { hhmm, isoDay, LABEL_MAX } from './common'

/** What a report reads: write-offs (administrations), stock movement per drug, or stays. */
export const REPORT_SOURCES = ['administrations', 'stock', 'stays'] as const
export type ReportSource = (typeof REPORT_SOURCES)[number]

/** The same operators, with the same meaning, as a field's conditions: one engine evaluates both. */
export const FILTER_OPS = CONDITION_OPS
export type FilterOp = (typeof FILTER_OPS)[number]
/** Operators whose value is a list. */
export const LIST_OPS: readonly FilterOp[] = ['in', 'notIn']
/** Operators that take no value. */
export const NO_VALUE_OPS: readonly FilterOp[] = ['empty', 'notEmpty']

/** One filter: a column, an operator, and a value (a list for in and notIn, none for empty and notEmpty; choices by option value). */
export const reportFilter = z.object({
  column: z.string().min(1),
  op: z.enum(FILTER_OPS),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
}).superRefine((f, ctx) => {
  const list = Array.isArray(f.value)
  if (LIST_OPS.includes(f.op) && !list) ctx.addIssue({ code: 'custom', path: ['value'], ...msg('reports.validation.listValue') })
  if (!LIST_OPS.includes(f.op) && !NO_VALUE_OPS.includes(f.op) && (list || f.value === undefined || f.value === '')) ctx.addIssue({ code: 'custom', path: ['value'], ...msg('reports.validation.oneValue') })
})
export type ReportFilter = z.infer<typeof reportFilter>

/** What a report shows. The period is chosen when it runs and is not part of it. */
export const reportDefinition = z.object({
  source: z.enum(REPORT_SOURCES),
  columns: z.array(z.string()).min(1, msg('reports.validation.oneColumn')).max(30, msg('reports.validation.maxColumns')),
  filters: z.array(reportFilter).max(10, msg('reports.validation.maxFilters')).default([]),
  groupBy: z.string().nullable().default(null),
})
export type ReportDefinition = z.infer<typeof reportDefinition>

export { DAY_END, DAY_START }

/** A period from `from` at fromTime to `to` at toTime, in the ward's local time; times left out, whole days. */
export const reportPeriod = z.object({
  from: isoDay('reports.validation.date'),
  to: isoDay('reports.validation.date'),
  fromTime: hhmm('reports.validation.time').default(DAY_START),
  toTime: hhmm('reports.validation.time').default(DAY_END),
})
/** A period as a report runs for it, times filled in. */
export type ReportPeriod = z.output<typeof reportPeriod>
/** The end of a period is not before its start. */
export const periodInOrder = (p: ReportPeriod) => `${p.from}T${p.fromTime}` <= `${p.to}T${p.toTime}`

/**
 * What to report and for when: a definition, or a saved report by id (reportId). The period runs
 * from `from` at fromTime to `to` at toTime, in the ward's local time; left out, whole days.
 * rows: false leaves the rows out and keeps the totals and groups.
 */
export const runReportInput = z.object({
  name: z.string().max(LABEL_MAX).optional(),
  definition: reportDefinition.optional(),
  reportId: z.string().optional(),
  rows: z.boolean().default(true),
  ...reportPeriod.shape,
})
  .refine((p) => Boolean(p.definition) !== Boolean(p.reportId), { ...msg('reports.validation.definitionOrId'), path: ['definition'] })
  .refine(periodInOrder, { ...msg('reports.validation.endBeforeStart'), path: ['to'] })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 366 * DAY_MS, { ...msg('reports.validation.maxYear'), path: ['to'] })
/** As the service takes it: a checked definition or a saved report's id, times and rows optional (callers in code may leave them out). */
export type RunReportInput = Omit<z.output<typeof runReportInput>, 'fromTime' | 'toTime' | 'rows'> & { fromTime?: string; toTime?: string; rows?: boolean }

/** A saved report's name. */
export const reportName = z.string().trim().min(1, msg('reports.validation.name')).max(LABEL_MAX, msg('reports.validation.nameLength'))

/** Save a report under a name; names are unique, whatever the case. */
export const saveReportInput = z.object({
  name: reportName,
  definition: reportDefinition,
})

/** A change to a saved report: only what changes; in the definition, only the parts sent (columns, filters, groupBy). */
export const reportPatch = z.object({
  name: reportName.optional(),
  definition: z.object({
    source: z.enum(REPORT_SOURCES).optional(),
    columns: reportDefinition.shape.columns.optional(),
    filters: z.array(reportFilter).max(10, msg('reports.validation.maxFilters')).optional(),
    groupBy: z.string().nullable().optional(),
  }).optional(),
})

/** `archived=true`: the ward's archived reports (to restore one) instead of the list. */
export const reportsQuery = z.object({ archived: z.enum(['true', 'false']).optional() })
