import { isLocale, t, type Locale } from '#shared/i18n'
import { DEFAULT_LOCALIZATION, localizationInput, type Localization, type Preferences } from '#shared/schemas/preferences'
import type { CurrentUser } from '#shared/types/auth'
import type { LocaleInfo } from '#shared/types/preferences'
import type { Db } from '../db/client'
import { audit } from './audit'
import { requestContext } from './context'
import type { Reply } from '#shared/types/reply'

/** The ward's default language; Ukrainian until someone chooses another. */
export async function getLocalization(db: Db): Promise<Localization> {
  const row = await db.selectFrom('settings').select('value').where('key', '=', 'localization').executeTakeFirst()
  if (!row) return DEFAULT_LOCALIZATION
  const parsed = localizationInput.safeParse(JSON.parse(row.value))
  return parsed.success ? parsed.data : DEFAULT_LOCALIZATION
}

/** Sets the ward's default language. The reply is in the saver's language, which may have just changed with it. */
export async function setLocalization(db: Db, user: CurrentUser, input: Localization): Promise<Reply> {
  const before = await getLocalization(db)
  const value = JSON.stringify(input)
  await db.insertInto('settings').values({ key: 'localization', value }).onConflict((oc) => oc.column('key').doUpdateSet({ value })).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'settings', objectId: 'localization', data: { before, after: input } })
  answerIn((await localeInfo(db, user.id)).current)
  return { message: t('localization.saved') }
}

/** A person's own preferences; `locale: null` follows the ward. */
export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const rows = await db.selectFrom('user_preferences').select(['key', 'value']).where('user_id', '=', userId as never).execute()
  const stored = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]))
  return { locale: isLocale(stored['locale']) ? stored['locale'] : null }
}

/** Saves what the person sent; a null value removes their choice, so the ward's default applies again. */
export async function setPreferences(db: Db, user: CurrentUser, input: Preferences) {
  const before = await getPreferences(db, user.id)
  for (const [key, value] of Object.entries(input)) {
    const remove = db.deleteFrom('user_preferences').where('user_id', '=', user.id as never).where('key', '=', key)
    if (value === null) await remove.execute()
    else {
      const json = JSON.stringify(value)
      await db.insertInto('user_preferences').values({ user_id: user.id as never, key, value: json })
        .onConflict((oc) => oc.columns(['user_id', 'key']).doUpdateSet({ value: json })).execute()
    }
  }
  await audit(db, { userId: user.id, action: 'preferences', object: 'user', objectId: user.id, data: { before, after: input } })
  const locale = await localeInfo(db, user.id)
  answerIn(locale.current)
  return { ...locale, message: t('common.language.changed') }
}

/** The language someone reads: their own choice, else the ward's default. */
export async function localeInfo(db: Db, userId: string | null): Promise<LocaleInfo> {
  const [{ defaultLocale }, own] = await Promise.all([getLocalization(db), userId ? getPreferences(db, userId) : { locale: null }])
  return { current: own.locale ?? defaultLocale, preference: own.locale, ward: defaultLocale }
}

/** Answers the rest of this request in `locale`: the language someone has just chosen. */
function answerIn(locale: Locale) {
  const ctx = requestContext.getStore()
  if (ctx) ctx.locale = locale
}
