import { AsyncLocalStorage } from 'node:async_hooks'
import type { Locale } from '#shared/i18n'

/**
 * What is known about the request being served, without passing it through every service:
 * the API key it came with, if any, so the audit log can say "через ключ «DHIS»", and the
 * language to answer in (the person's own, or the ward's default before anyone signs in).
 */
export interface RequestContext { keyId?: string; keyName?: string; locale?: Locale }
export const requestContext = new AsyncLocalStorage<RequestContext>()
export const currentContext = (): RequestContext => requestContext.getStore() ?? {}
