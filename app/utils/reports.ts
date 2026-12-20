import { intlLocale } from '#shared/i18n'
import type { ReportDefinition } from '#shared/schemas/reports'
import type { Cell, CellKind } from '#shared/types/reports'
import { formatDay, localDate } from '#shared/utils/dates'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * A report cell as text in the reader's way: 19.12.2026 and 0,9 in Ukrainian, 19/12/2026 and 0.9
 * in English. Numbers are never grouped, as in the Excel file.
 */
export function formatCell(value: Cell, kind: CellKind): string {
  if (value === null || value === undefined || value === '') return '—'
  const sep = intlLocale() === 'en-GB' ? '/' : '.'
  if (kind === 'datetime' && typeof value === 'string') { const d = new Date(value); return `${pad(d.getDate())}${sep}${pad(d.getMonth() + 1)}${sep}${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
  if (kind === 'date' && typeof value === 'string') return formatDay(value)
  if (typeof value === 'number') return new Intl.NumberFormat(intlLocale(), { useGrouping: false, maximumFractionDigits: 10 }).format(value)
  return String(value)
}

export type PeriodPreset = 'this' | 'last' | 'custom'

/** The period presets: this month to today, or the whole previous month. */
export function periodFor(preset: Exclude<PeriodPreset, 'custom'>, now = new Date()): { from: string; to: string } {
  if (preset === 'this') return { from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: localDate(now) }
  return { from: localDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: localDate(new Date(now.getFullYear(), now.getMonth(), 0)) }
}

/** An unsaved definition travels in the results page's address (no patient data in it). */
export const encodeDefinition = (d: ReportDefinition) => btoa(unescape(encodeURIComponent(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export function decodeDefinition(s: string): unknown {
  try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) } catch { return null }
}
