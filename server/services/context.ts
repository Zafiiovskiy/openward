import { AsyncLocalStorage } from 'node:async_hooks'
import type { Locale } from '#shared/i18n'
import type { CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { getLocalization, localeInfo } from './preferences'

/**
 * What is known about the request being served, without passing it through every service:
 * the API key it came with, if any, so the audit log can say "через ключ «DHIS»", and the
 * language to answer in (the person's own, or the ward's default before anyone signs in).
 */
export interface RequestContext { keyId?: string; keyName?: string; locale?: Locale }

const requestContext = new AsyncLocalStorage<RequestContext>()

/** The context of the request being served; empty outside one (seeding, tests). */
export const currentContext = (): RequestContext => requestContext.getStore() ?? {}

/**
 * Runs a request's work as `user`, for the app's API (`defineApi`) and MCP alike: the audit log
 * notes the key they came with, and replies are in their language.
 * @param user the person behind the request, or null before anyone is known: the ward's default language
 * @returns what `fn` returns
 */
export async function runAs<T>(db: Db, user: Pick<CurrentUser, 'id' | 'via'> | null, fn: () => T | Promise<T>): Promise<T> {
  const locale = user ? (await localeInfo(db, user.id)).current : (await getLocalization(db)).defaultLocale
  const via = user?.via
  return requestContext.run({ locale, ...(via ? { keyId: via.keyId, keyName: via.keyName } : {}) }, fn)
}

/** Answers the rest of this request in `locale`: the language someone has just chosen. */
export function answerIn(locale: Locale): void {
  const ctx = requestContext.getStore()
  if (ctx) ctx.locale = locale
}
