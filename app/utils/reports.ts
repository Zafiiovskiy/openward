import { intlLocale } from '#shared/i18n'
import type { LocationQuery } from 'vue-router'
import { DAY_END, DAY_START, reportDefinition, type ReportDefinition } from '#shared/schemas/reports'
import type { Cell, CellKind } from '#shared/types/reports'
import { formatDateTime, formatDay, localDate } from '#shared/utils/dates'

/**
 * A report cell as text in the reader's way: 19.12.2026 and 0,9 in Ukrainian, 19/12/2026 and 0.9
 * in English. Numbers are never grouped, as in the Excel file.
 */
export function formatCell(value: Cell, kind: CellKind): string {
  if (value === null || value === undefined || value === '') return '—'
  if (kind === 'datetime' && typeof value === 'string') return formatDateTime(value)
  if (kind === 'date' && typeof value === 'string') return formatDay(value)
  if (typeof value === 'number') return new Intl.NumberFormat(intlLocale(), { useGrouping: false, maximumFractionDigits: 10 }).format(value)
  return String(value)
}

/** This month, last month, or dates the person picks. */
export type PeriodPreset = 'this' | 'last' | 'custom'

/** The period presets: this month to today, or the whole previous month. */
export function periodFor(preset: Exclude<PeriodPreset, 'custom'>, now = new Date()): { from: string; to: string } {
  if (preset === 'this') return { from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: localDate(now) }
  return { from: localDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: localDate(new Date(now.getFullYear(), now.getMonth(), 0)) }
}

/** An unsaved definition travels in the results page's address (no patient data in it), as URL-safe base64. */
export const encodeDefinition = (d: ReportDefinition) => btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** Reads back what `encodeDefinition` wrote; null when the address was cut or changed by hand. Check it with the schema. */
export function decodeDefinition(s: string): unknown {
  try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) } catch { return null }
}

/** What a report run carries in the results page's address. */
export interface ReportAddress {
  name: string
  from: string
  to: string
  /** Empty when the period starts at the beginning of its first day. */
  fromTime: string
  /** Empty when the period ends at the end of its last day. */
  toTime: string
  /** A saved report run as saved; empty when the definition travels in the address. */
  report: string
  /** The saved report the setup started from, to open it again on the way back. */
  fromReport: string
  definition: ReportDefinition | null
}

/**
 * The results page's address for a run. Times travel only when they narrow the days, so a
 * whole-days link stays short; a saved report goes by its id, anything else as its definition.
 * @param run the period, the name and the definition from the setup form
 * @param report the saved report's id when it runs unchanged
 * @param fromReport the saved report the setup started from
 */
export function reportQuery(
  run: { name: string; from: string; to: string; fromTime: string; toTime: string; definition: ReportDefinition },
  report: string | null,
  fromReport: string | null,
): Record<string, string> {
  const query: Record<string, string> = { from: run.from, to: run.to, name: run.name }
  if (run.fromTime !== DAY_START) query['fromTime'] = run.fromTime
  if (run.toTime !== DAY_END) query['toTime'] = run.toTime
  if (report) query['report'] = report
  else query['def'] = encodeDefinition(run.definition)
  if (fromReport) query['from_report'] = fromReport
  return query
}

/**
 * Reads a run back from the results page's address; missing parts are empty, a definition that
 * does not parse is null.
 * @param query the route's query
 */
export function readReportQuery(query: LocationQuery): ReportAddress {
  const q = (k: string) => (typeof query[k] === 'string' ? query[k] : '')
  const parsed = q('def') ? reportDefinition.safeParse(decodeDefinition(q('def'))) : null
  return {
    name: q('name'),
    from: q('from'),
    to: q('to'),
    fromTime: q('fromTime'),
    toTime: q('toTime'),
    report: q('report'),
    fromReport: q('from_report'),
    definition: parsed?.success ? parsed.data : null,
  }
}
