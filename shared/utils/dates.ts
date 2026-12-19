/** Local calendar date as YYYY-MM-DD (never toISOString, which is UTC). */
export function localDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "14.03.2017" from "2017-03-14"; a dash for nothing. */
export function formatDay(day: string | null | undefined): string {
  if (!day) return '—'
  const [y, m, d] = day.split('-')
  return `${d}.${m}.${y}`
}

/** Whole years between a birth date and today. */
export function ageYears(birthDate: string, today = localDate()): number {
  const [by = 0, bm = 0, bd = 0] = birthDate.split('-').map(Number)
  const [ty = 0, tm = 0, td = 0] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}
