import type { uk } from './uk'

export const LOCALES = ['uk', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'uk'
/** Each language in its own words, as the switcher shows it. */
export const LOCALE_NAME: Record<Locale, string> = { uk: 'Українська', en: 'English' }
export const isLocale = (value: unknown): value is Locale => typeof value === 'string' && (LOCALES as readonly string[]).includes(value)

/**
 * A message whose words depend on a number. Ukrainian has `one` (1, 21), `few` (2–4, 22–24),
 * `many` (5–20, 25…) and `other` (fractions); English has `one` and `other`.
 */
export interface PluralForms { one?: string; few?: string; many?: string; other: string; readonly __plural: true }
export const plural = (forms: Omit<PluralForms, '__plural'>): PluralForms => ({ ...forms, __plural: true })

export type Params = Record<string, string | number>

/** The same keys as the Ukrainian messages, every one translated. */
export type Translation<T> = { [K in keyof T]: T[K] extends PluralForms ? PluralForms : T[K] extends string ? string : Translation<T[K]> }

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never
type Paths<T> = { [K in keyof T & string]: T[K] extends PluralForms | string ? K : Join<K, Paths<T[K]>> }[keyof T & string]

export type Messages = Translation<typeof uk>
/** Every message, as a dotted path: `common.save`, `beds.admit`. */
export type MessageKey = Paths<typeof uk>
