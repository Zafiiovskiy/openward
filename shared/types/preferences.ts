import type { Locale } from '../i18n/types'

/** Which language a person reads, and why: their own choice (`preference`), else the ward's. */
export interface LocaleInfo {
  current: Locale
  preference: Locale | null
  ward: Locale
}
