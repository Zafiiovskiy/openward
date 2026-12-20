import { z } from 'zod'
import { currentLocale, t, type MessageKey, type Params } from './i18n'

const ZOD_LOCALES = { uk: z.locales.uk(), en: z.locales.en() }

/**
 * Default validation messages in the current language (see `t`), on the server and in the
 * browser alike. The language is read when a value is checked, not when the schema is made.
 */
export function useLocalizedMessages() {
  z.config({ localeError: (issue) => ZOD_LOCALES[currentLocale()].localeError(issue) })
}

/**
 * A schema's own message, translated when the value is checked: `z.string().min(1, msg('ward.nameRequired'))`.
 * Schemas are built once when a module loads, before anyone's language is known, so never pass `t(…)` there.
 */
export const msg = (key: MessageKey, params?: Params) => ({ error: () => t(key, params) })
