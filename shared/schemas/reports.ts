import { z } from 'zod'

export const REPORT_SOURCES = ['administrations', 'stock', 'stays'] as const
export type ReportSource = (typeof REPORT_SOURCES)[number]

export const FILTER_OPS = ['eq', 'neq', 'in', 'notEmpty', 'empty'] as const
export type FilterOp = (typeof FILTER_OPS)[number]

export const reportFilter = z.object({
  column: z.string().min(1),
  op: z.enum(FILTER_OPS),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
})
export type ReportFilter = z.infer<typeof reportFilter>

/** What a report shows. The period is chosen when it runs and is not part of it. */
export const reportDefinition = z.object({
  source: z.enum(REPORT_SOURCES),
  columns: z.array(z.string()).min(1, 'Додайте хоча б одне поле').max(30, 'Не більше 30 полів'),
  filters: z.array(reportFilter).max(10, 'Не більше 10 фільтрів').default([]),
  groupBy: z.string().nullable().default(null),
})
export type ReportDefinition = z.infer<typeof reportDefinition>

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Вкажіть дату')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Вкажіть час')
/** A period runs from the start of its first minute to the end of its last: 00:00 to 23:59 is whole days. */
export const DAY_START = '00:00'
export const DAY_END = '23:59'

/** What to report and for when. Times are the ward's local time; left out, the period is whole days. */
export const runReportInput = z.object({
  name: z.string().max(80).optional(),
  definition: reportDefinition,
  from: day,
  to: day,
  fromTime: time.default(DAY_START),
  toTime: time.default(DAY_END),
})
  .refine((p) => `${p.from}T${p.fromTime}` <= `${p.to}T${p.toTime}`, { message: 'Кінець не може бути раніше початку', path: ['to'] })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 366 * 86_400_000, { message: 'Не довше року', path: ['to'] })
/** As the service takes it: a checked definition, times optional (callers in code may leave them out). */
export type RunReportInput = Omit<z.output<typeof runReportInput>, 'fromTime' | 'toTime'> & { fromTime?: string; toTime?: string }

export const saveReportInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80, 'Не довше 80 символів'),
  definition: reportDefinition,
})
