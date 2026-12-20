import { intlLocale, t } from '#shared/i18n'

const pad = (n: number) => String(n).padStart(2, '0')
/** Day, month and year as the reader writes them: 19.12.2026 in Ukrainian, 19/12/2026 in English. */
const dayText = (d: Date) => {
  const sep = intlLocale() === 'en-GB' ? '/' : '.'
  return `${pad(d.getDate())}${sep}${pad(d.getMonth() + 1)}${sep}${d.getFullYear()}`
}

/** "сьогодні 07:52", "вчора 18:40" or "17.12.2026 16:05" (in English: "today 07:52", "17/12/2026 16:05"). */
export function formatWhen(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  if (day(date) === day(now)) return t('common.todayAt', { time })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (day(date) === day(yesterday)) return t('common.yesterdayAt', { time })
  return `${dayText(date)} ${time}`
}

export const formatDate = (iso: string) => dayText(new Date(iso))

/** "ОП" from "Петренко Олена". */
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase()

/** Surname and first name, for cards and lists; the full name belongs on the person's own page. */
export const displayName = (name: string) => name.split(/\s+/).slice(0, 2).join(' ')

/** "4 цифри", "6 цифр" ("4 digits"): how long a PIN is, for the hint under the code cells. */
export const pinDigits = (n: number) => t('common.digits', { count: n })
