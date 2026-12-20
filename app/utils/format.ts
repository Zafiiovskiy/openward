import { t } from '#shared/i18n'
import { formatInstantDay, formatTime, localDate } from '#shared/utils/dates'

/**
 * When something happened, as nurses say it: today and yesterday in words, older days as a date.
 * @example formatWhen(iso) // "сьогодні 07:52", "вчора 18:40", "17.12.2026 16:05" ("today 07:52", "17/12/2026 16:05" in English)
 */
export function formatWhen(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const time = formatTime(date)
  if (localDate(date) === localDate(now)) return t('common.todayAt', { time })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (localDate(date) === localDate(yesterday)) return t('common.yesterdayAt', { time })
  return `${formatInstantDay(iso)} ${time}`
}

/** "19.12.2026" ("19/12/2026" in English): the day an instant falls on. */
export const formatDate = (iso: string) => formatInstantDay(iso)

/** Surname and first name, for cards and lists; the full name belongs on the person's own page. */
export { displayName } from '#shared/utils/names'

/** "4 цифри", "6 цифр" ("4 digits"): how long a PIN is, for the hint under the code cells. */
export const pinDigits = (n: number) => t('common.digits', { count: n })
