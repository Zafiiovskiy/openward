import { z } from 'zod'
import { DEFAULT_LOCALE, LOCALES } from '../i18n/types'

/** A person's own preferences. `locale: null` follows the ward's default language. */
export const preferencesInput = z.object({
  locale: z.enum(LOCALES).nullable(),
})
export type Preferences = z.output<typeof preferencesInput>

/** Settings › Мова: the language for everyone who hasn't chosen their own, and on the sign-in page. */
export const localizationInput = z.object({
  defaultLocale: z.enum(LOCALES),
})
export type Localization = z.output<typeof localizationInput>
/** Until Settings › Мова is saved. */
export const DEFAULT_LOCALIZATION: Localization = { defaultLocale: DEFAULT_LOCALE }
