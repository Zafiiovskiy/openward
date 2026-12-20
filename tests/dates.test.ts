import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, setLocaleSource } from '#shared/i18n'
import { addMonths, ageYears, dayRange, formatDateTime, formatDay, formatMonth, givenAtFrom, monthRange, stayDays } from '#shared/utils/dates'
import { formatWhen } from '../app/utils/format'

// Dates are built with local constructors, so the expectations hold in any time zone.
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min)

describe('dates', () => {
  afterEach(() => setLocaleSource(() => DEFAULT_LOCALE))

  it('writes days with dots in Ukrainian and slashes in English', () => {
    const iso = at(2026, 12, 19, 7, 5).toISOString()
    expect([formatDay('2026-12-19'), formatDateTime(iso), formatMonth('2027-08')]).toEqual(['19.12.2026', '19.12.2026 07:05', '08.2027'])
    setLocaleSource(() => 'en')
    expect([formatDay('2026-12-19'), formatDateTime(iso), formatMonth('2027-08')]).toEqual(['19/12/2026', '19/12/2026 07:05', '08/2027'])
  })

  it('says today and yesterday, and the date for older instants', () => {
    const now = at(2027, 1, 1, 9)
    expect(formatWhen(at(2027, 1, 1, 7, 52).toISOString(), now)).toBe('сьогодні 07:52')
    expect(formatWhen(at(2026, 12, 31, 18, 40).toISOString(), now)).toBe('вчора 18:40')
    expect(formatWhen(at(2026, 12, 30, 16, 5).toISOString(), now)).toBe('30.12.2026 16:05')
  })

  it('counts whole days on the ward, never below zero', () => {
    const admitted = at(2026, 12, 10, 14).toISOString()
    expect(stayDays(admitted, null, at(2026, 12, 10, 20))).toBe(0)
    expect(stayDays(admitted, null, at(2026, 12, 12, 13))).toBe(1)
    expect(stayDays(admitted, at(2026, 12, 15, 14).toISOString(), at(2027, 1, 1))).toBe(5)
    expect(stayDays(admitted, null, at(2026, 12, 9))).toBe(0)
  })

  it('turns a year older on the birthday, not the day before', () => {
    expect(ageYears('2016-12-20', '2026-12-20')).toBe(10)
    expect(ageYears('2016-12-21', '2026-12-20')).toBe(9)
    expect(ageYears('2016-02-29', '2027-02-28')).toBe(10)
    expect(ageYears('2026-12-20', '2026-12-20')).toBe(0)
  })

  it('gives a day and a month as instants across a month and a year end', () => {
    expect(dayRange('2026-12-31')).toEqual([at(2026, 12, 31).toISOString(), at(2027, 1, 1).toISOString()])
    expect(dayRange('2027-02-28')).toEqual([at(2027, 2, 28).toISOString(), at(2027, 3, 1).toISOString()])
    expect(monthRange('2026-12')).toEqual([at(2026, 12, 1).toISOString(), at(2027, 1, 1).toISOString()])
  })

  it('adds months across a year end', () => {
    expect(addMonths('2026-12', 2)).toBe('2027-02')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
  })

  it('reads a time of day written on a night shift as last night once it is later than now', () => {
    const now = at(2026, 12, 20, 0, 30)
    expect(givenAtFrom('00:20', now)).toEqual(at(2026, 12, 20, 0, 20))
    expect(givenAtFrom('00:34', now)).toEqual(at(2026, 12, 20, 0, 34))
    expect(givenAtFrom('23:50', now)).toEqual(at(2026, 12, 19, 23, 50))
  })
})
