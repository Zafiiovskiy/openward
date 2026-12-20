import { DEFAULT_LOCALE, isLocale, type Locale } from '#shared/i18n'
import type { LocaleInfo } from '#shared/types/preferences'

const STORAGE_KEY = 'openward:locale'

/**
 * The language the interface speaks. It comes with `/api/auth/me`: the person's own choice,
 * else the ward's default (Settings › Мова). The last one is kept in this browser too, so the
 * first paint after a reload is already in the right language.
 */
export function useI18n() {
  const locale = useState<Locale>('locale', () => {
    const stored = import.meta.client ? localStorage.getItem(STORAGE_KEY) : null
    return isLocale(stored) ? stored : DEFAULT_LOCALE
  })
  const info = useState<LocaleInfo | null>('locale-info', () => null)

  /** Takes the language the server says this person reads. */
  function apply(next: LocaleInfo) {
    info.value = next
    locale.value = next.current
    if (import.meta.client) localStorage.setItem(STORAGE_KEY, next.current)
  }

  /**
   * Saves the person's own language (`null`: follow the ward) and switches to it at once.
   * @returns the reply's message, for the toast
   */
  async function choose(preference: Locale | null) {
    const result = await $fetch('/api/preferences', { method: 'PUT', body: { locale: preference } })
    apply(result)
    return result.message
  }

  return { locale, info, apply, choose }
}
