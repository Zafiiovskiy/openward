import { isLocale, t } from '#shared/i18n'
import { DEFAULT_LOCALIZATION, localizationInput, type Localization, type Preferences } from '#shared/schemas/preferences'
import type { LocaleInfo } from '#shared/types/preferences'
import type { Reply } from '#shared/types/reply'
import type { Db } from '../db/client'
import { parseJson } from '../utils/json'
import { audit, type Actor } from './audit'
import { answerIn } from './context'
import { readSetting, writeSetting, type Setting } from './settings'

const LOCALIZATION: Setting<Localization> = { key: 'localization', schema: localizationInput, fallback: DEFAULT_LOCALIZATION }

/** The ward's default language; Ukrainian until someone chooses another. */
export const getLocalization = (db: Db): Promise<Localization> => readSetting(db, LOCALIZATION)

/** Sets the ward's default language. The reply is in the saver's language, which may have just changed with it. */
export async function setLocalization(db: Db, actor: Actor, input: Localization, now = new Date()): Promise<Reply> {
  await writeSetting(db, actor, LOCALIZATION, input, now)
  answerIn((await localeInfo(db, actor.id)).current)
  return { message: t('localization.saved') }
}

/** A person's own preferences; `locale: null` follows the ward. */
export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const rows = await db.selectFrom('user_preferences').select(['key', 'value']).where('user_id', '=', userId as never).execute()
  const stored = Object.fromEntries(rows.map((r) => [r.key, parseJson<unknown>(r.value, null)]))
  return { locale: isLocale(stored['locale']) ? stored['locale'] : null }
}

/** Saves what the person sent; a null value removes their choice, so the ward's default applies again. */
export async function setPreferences(db: Db, user: Actor, input: Preferences, now = new Date()) {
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
  await audit(db, { userId: user.id, action: 'preferences', object: 'user', objectId: user.id, data: { before, after: input } }, now)
  const locale = await localeInfo(db, user.id)
  answerIn(locale.current)
  return { ...locale, message: t('common.language.changed') }
}

/** The language someone reads: their own choice, else the ward's default. */
export async function localeInfo(db: Db, userId: string | null): Promise<LocaleInfo> {
  const [{ defaultLocale }, own] = await Promise.all([getLocalization(db), userId ? getPreferences(db, userId) : { locale: null }])
  return { current: own.locale ?? defaultLocale, preference: own.locale, ward: defaultLocale }
}
