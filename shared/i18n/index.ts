import { en } from './en'
import { uk } from './uk'
import { DEFAULT_LOCALE, type Locale, type MessageKey, type Messages, type Params, type PluralForms } from './types'

export type { Locale, MessageKey, Params, PluralForms, Translation } from './types'
export { LOCALES, DEFAULT_LOCALE, LOCALE_NAME, isLocale, plural } from './types'

/**
 * The interface's words in Ukrainian and English, for the browser and the server alike.
 * Words live in `shared/i18n/<locale>/<area>.ts`; Ukrainian is the source and English must
 * have every key (`Translation<typeof uk>`), so a missing translation fails the typecheck.
 *
 * `t('beds.admit')` reads the current language: in the browser the signed-in person's choice
 * (or the ward's default), on the server the language of the person behind the request.
 * Never call `t` when a module loads; keep keys in module-level data and translate where shown.
 */
const MESSAGES: Record<Locale, Messages> = { uk, en }

let source: () => Locale = () => DEFAULT_LOCALE

/** Where `t` reads the current language from: the browser's state, or the server's request. */
export function setLocaleSource(read: () => Locale) {
  source = read
}

export const currentLocale = (): Locale => source()

const isPlural = (value: unknown): value is PluralForms => typeof value === 'object' && value !== null && '__plural' in value

function lookup(messages: Messages, key: string): string | PluralForms | undefined {
  let node: unknown = messages
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' || isPlural(node) ? node : undefined
}

const pluralRules = new Map<Locale, Intl.PluralRules>()
function pluralForm(forms: PluralForms, count: number, locale: Locale): string {
  let rules = pluralRules.get(locale)
  if (!rules) pluralRules.set(locale, (rules = new Intl.PluralRules(locale)))
  const category = rules.select(count) as keyof Omit<PluralForms, '__plural'>
  return forms[category] ?? forms.other
}

/**
 * The words for `key` with `{name}` placeholders filled from `params`. A plural message picks
 * its form by `params.count` ("1 ампулу", "2 ампули", "5 ампул"). Falls back to Ukrainian, then the key.
 */
export function t(key: MessageKey, params?: Params, locale: Locale = currentLocale()): string {
  const message = lookup(MESSAGES[locale], key) ?? lookup(MESSAGES[DEFAULT_LOCALE], key)
  if (message === undefined) return key
  const text = isPlural(message) ? pluralForm(message, Number(params?.['count'] ?? 0), locale) : message
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

/** True when `key` has words (to translate data that may or may not be a known key). */
export const hasMessage = (key: string, locale: Locale = currentLocale()) => lookup(MESSAGES[locale], key) !== undefined

/** BCP 47 tag for Intl formatting: Ukrainian, or British English (day before month, 24-hour clock). */
export const intlLocale = (locale: Locale = currentLocale()) => (locale === 'en' ? 'en-GB' : 'uk-UA')
