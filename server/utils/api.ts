import type { H3Event } from 'h3'
import type { z } from 'zod'
import { t } from '#shared/i18n'
import type { Permission } from '#shared/permissions'
import { BEARER, type CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { userForSession } from '../services/auth'
import { AppError, ValidationError, forbidden, parseInput, tooManyAttempts, unauthorized } from '../services/errors'
import { requestContext, type RequestContext } from '../services/context'
import { getLocalization, localeInfo } from '../services/preferences'
import { userForKey } from '../services/keys'
import { AttemptLimiter } from '../services/limiter'

/**
 * Every API route goes through `defineApi` (signed-in only) or `definePublicApi`.
 * Input is parsed with zod before the handler runs, access is checked against the
 * person's permissions, and the handler's return type flows to the app through
 * Nitro's typed routes, so `useFetch('/api/...')` is typed end to end.
 * Routes stay thin: parse, check access, call a service.
 */
type Infer<S> = S extends z.ZodType ? z.infer<S> : undefined

interface Context<U, Q, B, P> {
  event: H3Event
  db: Db
  user: U
  query: Q
  body: B
  params: P
}

interface Options<U, Q extends z.ZodType | undefined, B extends z.ZodType | undefined, P extends z.ZodType | undefined, R> {
  query?: Q
  body?: B
  params?: P
  handler: (ctx: Context<U, Infer<Q>, Infer<B>, Infer<P>>) => R | Promise<R>
}

/** Wrong API keys from one address are slowed down like wrong passwords. */
const keyFailures = new AttemptLimiter()

/**
 * The person behind a request: a signed-in browser (session cookie) or an API key
 * (`Authorization: Bearer ow_…`), which acts as its owner with the key's permissions.
 */
export async function requestUser(event: H3Event, db: Db): Promise<CurrentUser | null> {
  const header = getRequestHeader(event, 'authorization')
  if (header?.startsWith(BEARER)) {
    const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
    const wait = keyFailures.retryAfter(ip)
    if (wait) throw tooManyAttempts(wait, 'app.errors.tooManyKeyAttempts')
    const user = await userForKey(db, header.slice(BEARER.length).trim())
    if (!user) { keyFailures.fail(ip); throw new AppError(401, 'invalid_key', t('app.errors.invalidKey')) }
    keyFailures.reset(ip)
    return user
  }
  return userForSession(db, readSessionToken(event))
}

/**
 * A route for someone signed in: a browser session or an API key.
 * @param options.can the permission the route needs
 * @throws AppError 401 `unauthorized` when nobody is signed in, 401 `locked` on a locked station (unless `whileLocked`), 403 `person_only` for a key on a `person` route, 403 `forbidden` without `can`
 */
export function defineApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined, P extends z.ZodType | undefined = undefined>(
  options: Options<CurrentUser, Q, B, P, R> & {
    can?: Permission
    /** Only a person in the app, never an API key: PIN signatures and accounts. */
    person?: true
    /** Allowed while the station is locked: choosing who unlocks it, and the PIN that does. */
    whileLocked?: true
  },
) {
  return build(options, async (event, db) => {
    const user = await requestUser(event, db)
    if (!user) throw unauthorized()
    if (user.locked && !options.whileLocked) throw new AppError(401, 'locked', t('app.errors.locked'))
    if (options.person && user.via) throw new AppError(403, 'person_only', t('app.errors.personOnly'))
    if (options.can && !user.permissions.includes(options.can)) throw forbidden()
    return user
  })
}

/** A route that works before sign-in (sign-in itself, invites, first setup); `user` is the session's person or null. API keys aren't read here. */
export function definePublicApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined, P extends z.ZodType | undefined = undefined>(
  options: Options<CurrentUser | null, Q, B, P, R>,
) {
  return build(options, (event, db) => userForSession(db, readSessionToken(event)))
}

function build<U, R>(
  options: { query?: z.ZodType | undefined; body?: z.ZodType | undefined; params?: z.ZodType | undefined; handler: (ctx: Context<U, never, never, never>) => R | Promise<R> },
  resolveUser: (event: H3Event, db: Db) => Promise<U>,
) {
  return defineEventHandler(async (event) => {
    const db = useDb()
    // Errors before anyone is known (a wrong key, a locked station) speak the ward's language.
    const ctx: RequestContext = { locale: (await getLocalization(db)).defaultLocale }
    try {
      return await requestContext.run(ctx, async () => {
        const user = await resolveUser(event, db)
        const person = user as CurrentUser | null
        if (person?.via) Object.assign(ctx, { keyId: person.via.keyId, keyName: person.via.keyName })
        if (person) ctx.locale = (await localeInfo(db, person.id)).current
        const params = options.params ? parse(options.params, getRouterParams(event)) : undefined
        const query = options.query ? parse(options.query, getQuery(event)) : undefined
        const body = options.body ? parse(options.body, await readBody(event)) : undefined
        return await options.handler({ event, db, user, query, body, params } as Context<U, never, never, never>)
      })
    } catch (error) {
      if (error instanceof AppError) {
        throw createError({
          statusCode: error.status,
          statusMessage: error.code,
          data: { errors: error instanceof ValidationError ? error.errors : [{ field: error.field ?? null, code: error.code, message: error.message }] },
        })
      }
      throw error
    }
  })
}

/** Errors are structured for people and agents: which field, what code, why. */
const parse = parseInput
