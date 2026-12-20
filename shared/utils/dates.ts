import { currentLocale } from '../i18n'

/**
 * Dates and times in one place, for the browser and the server alike. Days ("2026-12-19") and
 * months ("2026-12") are the ward's local calendar; instants are ISO strings in UTC. The server
 * runs in the hospital's time zone, so "local" means the same on both sides.
 */

/** A minute in milliseconds. */
export const MINUTE_MS = 60_000
/** An hour in milliseconds. */
export const HOUR_MS = 60 * MINUTE_MS
/** 24 hours in milliseconds. A calendar day can be an hour longer or shorter: step days with `addDays`. */
export const DAY_MS = 24 * HOUR_MS

/** A period runs from the start of its first minute to the end of its last: 00:00 to 23:59 is whole days. */
export const DAY_START = '00:00'
/** The last minute of a day, the end of a whole-day period (see `DAY_START`). */
export const DAY_END = '23:59'

/** "07" from 7: two digits for days, months, hours and minutes. */
export const pad2 = (n: number): string => String(n).padStart(2, '0')

/** What separates day, month and year: "19/12/2026" in English, "19.12.2026" otherwise. */
export const dateSep = (): string => (currentLocale() === 'en' ? '/' : '.')

/** Local calendar date as YYYY-MM-DD (never toISOString, which is UTC): "2026-12-19". */
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Local calendar month as YYYY-MM. */
export const localMonth = (date = new Date()): string => localDate(date).slice(0, 7)

/** "14.03.2017" from "2017-03-14" ("14/03/2017" in English); a dash for nothing. */
export function formatDay(day: string | null | undefined): string {
  if (!day) return '—'
  const [y, m, d] = day.split('-')
  const sep = dateSep()
  return `${d}${sep}${m}${sep}${y}`
}

/**
 * "07:52" (or "07:52:09" with seconds): an instant's local time on a 24-hour clock.
 * @param at an ISO instant or a Date
 */
export function formatTime(at: string | Date, { seconds = false } = {}): string {
  const d = new Date(at)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}${seconds ? `:${pad2(d.getSeconds())}` : ''}`
}

/** "19.12.2026" ("19/12/2026" in English): the local day an instant falls on. */
export function formatInstantDay(iso: string): string {
  const d = new Date(iso)
  const sep = dateSep()
  return `${pad2(d.getDate())}${sep}${pad2(d.getMonth() + 1)}${sep}${d.getFullYear()}`
}

/** "19.12.2026 07:52" ("19/12/2026 07:52" in English). */
export const formatDateTime = (iso: string): string => `${formatInstantDay(iso)} ${formatTime(iso)}`

/** "19.12 07:52" ("19/12 07:52" in English): an instant of this year, without the year. */
export function formatShortDateTime(iso: string): string {
  const d = new Date(iso)
  return `${pad2(d.getDate())}${dateSep()}${pad2(d.getMonth() + 1)} ${formatTime(d)}`
}

/**
 * "08.2027" from "2027-08" ("08/2027" in English), as months are printed on packs.
 * @param empty what to show for no month
 */
export function formatMonth(ym: string | null | undefined, empty = '—'): string {
  return ym ? `${ym.slice(5, 7)}${dateSep()}${ym.slice(0, 4)}` : empty
}

/** "2027-02" from addMonths("2026-12", 2); n may be negative. */
export function addMonths(ym: string, n: number): string {
  const [y = 0, m = 1] = ym.split('-').map(Number)
  return localMonth(new Date(y, m - 1 + n, 1))
}

/** "2027-01-01" from addDays("2026-12-31", 1); n may be negative. */
export function addDays(day: string, n: number): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n))
}

/**
 * A local time of day, some days before `now`: "3 days ago at 09:15".
 * @param days how many calendar days back (0: today)
 */
export function daysAgoAt(now: Date, days: number, hour: number, minute = 0): Date {
  const d = new Date(now)
  d.setDate(d.getDate() - days)
  d.setHours(hour, minute, 0, 0)
  return d
}

/**
 * Whole days on the ward: 0 on the day of admission, never negative.
 * @param dischargedAt the end of the stay; left out (or null), the stay is still open and counts to `now`
 */
export function stayDays(admittedAt: string, dischargedAt?: string | null, now = new Date()): number {
  const end = dischargedAt ? Date.parse(dischargedAt) : now.getTime()
  return Math.max(0, Math.floor((end - Date.parse(admittedAt)) / DAY_MS))
}

/** A local calendar day ("2026-12-19") as ISO instants [start, end), for `>= start and < end` queries. */
export function dayRange(day: string): [string, string] {
  const start = new Date(`${day}T00:00:00`)
  const end = new Date(start)
  end.setDate(start.getDate() + 1)
  return [start.toISOString(), end.toISOString()]
}

/** A local calendar month ("2026-12") as ISO instants [start, end), for `>= start and < end` queries. */
export function monthRange(ym: string): [string, string] {
  const [y = 0, m = 1] = ym.split('-').map(Number)
  return [new Date(y, m - 1, 1).toISOString(), new Date(y, m, 1).toISOString()]
}

/**
 * A period as ISO instants [start, end): from the start of `from` at fromTime to the end of the
 * minute `to` at toTime, in local time. Whole days by default.
 */
export function periodRange(from: string, to: string, fromTime = DAY_START, toTime = DAY_END): { start: string; end: string } {
  const end = new Date(`${to}T${toTime}:00`)
  end.setMinutes(end.getMinutes() + 1)
  return { start: new Date(`${from}T${fromTime}:00`).toISOString(), end: end.toISOString() }
}

/**
 * Whole years between a birth date and today: the birthday itself counts.
 * @param today the clock, as a local day ("2026-12-19"); tests pass a fixed one
 */
export function ageYears(birthDate: string, today = localDate()): number {
  const [by = 0, bm = 0, bd = 0] = birthDate.split('-').map(Number)
  const [ty = 0, tm = 0, td = 0] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/**
 * A report period in words: "01.12.2026 – 19.12.2026" for whole days,
 * "19.12.2026 08:00 – 19.12.2026 20:00" when either end has its own time.
 */
export function formatPeriod(from: string, to: string, fromTime = DAY_START, toTime = DAY_END): string {
  if (fromTime === DAY_START && toTime === DAY_END) return `${formatDay(from)} – ${formatDay(to)}`
  return `${formatDay(from)} ${fromTime} – ${formatDay(to)} ${toTime}`
}

/**
 * The instant a dose was given, from the time of day a nurse writes ("02:30"): today at that time,
 * or yesterday when that would be more than `ahead` ms after now (a night shift writing after midnight).
 * @param hhmm "HH:MM", local
 * @param now the clock that decides which day
 * @param ahead how far past now still counts as today (a clock a little fast)
 */
export function givenAtFrom(hhmm: string, now = new Date(), ahead = 5 * MINUTE_MS): Date {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  const date = new Date(now)
  date.setHours(h, m, 0, 0)
  if (date.getTime() > now.getTime() + ahead) date.setDate(date.getDate() - 1)
  return date
}
