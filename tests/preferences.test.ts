import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, setLocaleSource, t } from '#shared/i18n'
import { en } from '#shared/i18n/en'
import { uk } from '#shared/i18n/uk'
import { preferencesInput } from '#shared/schemas/preferences'
import { quantityText } from '#shared/utils/plural'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { currentContext, requestContext } from '../server/services/context'
import { getLocalization, getPreferences, localeInfo, setLocalization, setPreferences } from '../server/services/preferences'
import { freshDb } from './helpers'

describe('Languages', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  let nurse: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
  })
  afterEach(() => setLocaleSource(() => DEFAULT_LOCALE))

  it('follows the ward until a person chooses their own, and back again', async () => {
    expect(await localeInfo(db, nurse.id)).toEqual({ current: 'uk', preference: null, ward: 'uk' })
    await setLocalization(db, admin, { defaultLocale: 'en' })
    expect(await getLocalization(db)).toEqual({ defaultLocale: 'en' })
    expect(await localeInfo(db, nurse.id)).toEqual({ current: 'en', preference: null, ward: 'en' })
    expect(await localeInfo(db, null)).toEqual({ current: 'en', preference: null, ward: 'en' })

    const chosen = await setPreferences(db, nurse, { locale: 'uk' })
    expect(chosen).toMatchObject({ current: 'uk', preference: 'uk', ward: 'en' })
    expect(await getPreferences(db, nurse.id)).toEqual({ locale: 'uk' })
    expect((await localeInfo(db, admin.id)).current).toBe('en')

    await setPreferences(db, nurse, { locale: null })
    expect(await localeInfo(db, nurse.id)).toEqual({ current: 'en', preference: null, ward: 'en' })
    expect(await db.selectFrom('user_preferences').selectAll().execute()).toEqual([])
  })

  it('answers in the language just chosen and records who changed it', async () => {
    const ctx = { locale: 'uk' as const }
    setLocaleSource(() => currentContext().locale ?? DEFAULT_LOCALE)
    const result = await requestContext.run({ ...ctx }, () => setPreferences(db, nurse, { locale: 'en' }))
    expect(result.message).toBe('Language changed')
    const log = await db.selectFrom('audit_log').selectAll().where('action', '=', 'preferences').execute()
    expect(log).toHaveLength(1)
    expect(preferencesInput.safeParse({ locale: 'de' }).success).toBe(false)
  })

  it('has every word in both languages, plurals included', () => {
    setLocaleSource(() => 'uk')
    expect([1, 2, 5, 21].map((n) => quantityText(n, 'амп.'))).toEqual(['1 ампулу', '2 ампули', '5 ампул', '21 ампулу'])
    expect(t('common.save')).toBe('Зберегти')
    setLocaleSource(() => 'en')
    expect([1, 2, 5].map((n) => quantityText(n, 'амп.'))).toEqual(['1 ampoule', '2 ampoules', '5 ampoules'])
    expect(quantityText(2, 'мл')).toBe('2 мл')
    expect(t('common.save')).toBe('Save')
    expect(t('account.open', { name: 'Петренко Олена', role: 'Nurse' })).toBe('Петренко Олена, Nurse. My account')
  })

  it('fills the same placeholders in English as in Ukrainian, and leaves nothing empty', () => {
    const leaves = (node: unknown, path: string[] = []): [string, string][] => {
      if (typeof node === 'string') return [[path.join('.'), node]]
      if (typeof node !== 'object' || node === null) return []
      return Object.entries(node).filter(([k]) => k !== '__plural').flatMap(([k, v]) => leaves(v, [...path, k]))
    }
    const holes = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(' ')
    const english = new Map(leaves(en))
    const mismatched = leaves(uk).filter(([key, text]) => {
      const pluralKey = key.replace(/\.(one|few|many|other)$/, '.other')
      const translated = english.get(key) ?? english.get(pluralKey)
      return !translated?.trim() || holes(translated) !== holes(text)
    }).map(([key]) => key)
    expect(mismatched).toEqual([])
  })
})
