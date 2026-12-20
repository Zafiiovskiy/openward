import { setLocaleSource } from '#shared/i18n'
import { useLocalizedMessages } from '#shared/zod'

/** `t` and validation messages read the language from the app's state, so switching re-renders every word. */
export default defineNuxtPlugin(() => {
  const { locale } = useI18n()
  setLocaleSource(() => locale.value)
  useLocalizedMessages()
  if (import.meta.client) watchEffect(() => (document.documentElement.lang = locale.value))
})
