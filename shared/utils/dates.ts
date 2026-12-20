import { currentLocale } from '../i18n'

/** Local calendar date as YYYY-MM-DD (never toISOString, which is UTC). */
export function localDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "14.03.2017" from "2017-03-14" ("14/03/2017" in English); a dash for nothing. */
export function formatDay(day: string | null | undefined): string {
  if (!day) return '—'
  const [y, m, d] = day.split('-')
  const sep = currentLocale() === 'en' ? '/' : '.'
  return `${d}${sep}${m}${sep}${y}`
}

/** Whole years between a birth date and today. */
export function ageYears(birthDate: string, today = localDate()): number {
  const [by = 0, bm = 0, bd = 0] = birthDate.split('-').map(Number)
  const [ty = 0, tm = 0, td = 0] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/**
 * A report period in words: "01.12.2026 – 19.12.2026" for whole days,
 * "19.12.2026 08:00 – 19.12.2026 20:00" when either end has its own time.
 */
export function formatPeriod(from: string, to: string, fromTime = '00:00', toTime = '23:59'): string {
  if (fromTime === '00:00' && toTime === '23:59') return `${formatDay(from)} – ${formatDay(to)}`
  return `${formatDay(from)} ${fromTime} – ${formatDay(to)} ${toTime}`
}
