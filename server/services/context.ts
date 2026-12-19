import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * What is known about the request being served, without passing it through every service:
 * the API key it came with, if any, so the audit log can say "через ключ «DHIS»".
 */
export interface RequestContext { keyId?: string; keyName?: string }
export const requestContext = new AsyncLocalStorage<RequestContext>()
export const currentContext = (): RequestContext => requestContext.getStore() ?? {}
