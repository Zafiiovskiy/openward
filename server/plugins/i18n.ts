import { DEFAULT_LOCALE, setLocaleSource } from '#shared/i18n'
import { currentContext } from '../services/context'

/** On the server, `t` speaks the language of the person behind the request (see defineApi). */
export default defineNitroPlugin(() => setLocaleSource(() => currentContext().locale ?? DEFAULT_LOCALE))
