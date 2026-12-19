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
export const reportPeriod = z.object({ from: day, to: day })
  .refine((p) => p.from <= p.to, { message: 'Початок не може бути пізніше кінця', path: ['to'] })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 366 * 86_400_000, { message: 'Не довше року', path: ['to'] })

export const runReportInput = z.object({ name: z.string().max(80).optional(), definition: reportDefinition, from: day, to: day })
  .refine((p) => p.from <= p.to, { message: 'Початок не може бути пізніше кінця', path: ['to'] })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 366 * 86_400_000, { message: 'Не довше року', path: ['to'] })

export const saveReportInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80, 'Не довше 80 символів'),
  definition: reportDefinition,
})
