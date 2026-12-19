const pad = (n: number) => String(n).padStart(2, '0')

/** "сьогодні 07:52", "вчора 18:40" or "17.12.2026 16:05". */
export function formatWhen(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  if (day(date) === day(now)) return `сьогодні ${time}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (day(date) === day(yesterday)) return `вчора ${time}`
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${time}`
}

export const formatDate = (iso: string) => {
  const date = new Date(iso)
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`
}

/** "ОП" from "Петренко Олена". */
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase()

/** Surname and first name, for cards and lists; the full name belongs on the person's own page. */
export const displayName = (name: string) => name.split(/\s+/).slice(0, 2).join(' ')

/** "4 цифри", "6 цифр": how long a PIN is, for the hint under the code cells. */
export const pinDigits = (n: number) => `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'цифри' : 'цифр'}`
