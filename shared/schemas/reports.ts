import { z } from 'zod'
import { CONDITION_OPS } from '../fields/types'
import { msg } from '../zod'

export const REPORT_SOURCES = ['administrations', 'stock', 'stays'] as const
export type ReportSource = (typeof REPORT_SOURCES)[number]

/** The same operators, with the same meaning, as a field's conditions: one engine evaluates both. */
export const FILTER_OPS = CONDITION_OPS
export type FilterOp = (typeof FILTER_OPS)[number]
export const LIST_OPS: readonly FilterOp[] = ['in', 'notIn']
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

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg('reports.validation.date'))
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, msg('reports.validation.time'))
/** A period runs from the start of its first minute to the end of its last: 00:00 to 23:59 is whole days. */
export const DAY_START = '00:00'
export const DAY_END = '23:59'

/**
 * What to report and for when: a definition, or a saved report by id (reportId). The period runs
 * from `from` at fromTime to `to` at toTime, in the ward's local time; left out, whole days.
 * rows: false leaves the rows out and keeps the totals and groups.
 */
export const runReportInput = z.object({
  name: z.string().max(80).optional(),
  definition: reportDefinition.optional(),
  reportId: z.string().optional(),
  rows: z.boolean().default(true),
  from: day,
  to: day,
  fromTime: time.default(DAY_START),
  toTime: time.default(DAY_END),
})
  .refine((p) => Boolean(p.definition) !== Boolean(p.reportId), { ...msg('reports.validation.definitionOrId'), path: ['definition'] })
  .refine((p) => `${p.from}T${p.fromTime}` <= `${p.to}T${p.toTime}`, { ...msg('reports.validation.endBeforeStart'), path: ['to'] })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 366 * 86_400_000, { ...msg('reports.validation.maxYear'), path: ['to'] })
/** As the service takes it: a checked definition or a saved report's id, times and rows optional (callers in code may leave them out). */
export type RunReportInput = Omit<z.output<typeof runReportInput>, 'fromTime' | 'toTime' | 'rows'> & { fromTime?: string; toTime?: string; rows?: boolean }

export const saveReportInput = z.object({
  name: z.string().trim().min(1, msg('reports.validation.name')).max(80, msg('reports.validation.nameLength')),
  definition: reportDefinition,
})

/** A change to a saved report: only what changes; in the definition, only the parts sent (columns, filters, groupBy). */
export const reportPatch = z.object({
  name: saveReportInput.shape.name.optional(),
  definition: z.object({
    source: z.enum(REPORT_SOURCES).optional(),
    columns: reportDefinition.shape.columns.optional(),
    filters: z.array(reportFilter).max(10, msg('reports.validation.maxFilters')).optional(),
    groupBy: z.string().nullable().optional(),
  }).optional(),
})
