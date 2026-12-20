import type { H3Event } from 'h3'
import type { z } from 'zod'
import { t } from '#shared/i18n'
import type { Permission } from '#shared/permissions'
import type { CurrentUser } from '#shared/types/auth'
import type { ApiErrorBody } from '#shared/types/errors'
import type { Db } from '../db/client'
import { userForSession } from '../services/sessions'
import { AppError, TooManyAttempts, ValidationError, forbidden, parseInput, tooManyAttempts, unauthorized } from '../services/errors'
import { runAs } from '../services/context'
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
 * The person behind an API key (`Authorization: Bearer ow_…`), acting with the key's permissions.
 * Anything else after `Bearer` counts as a wrong key; no header reads as nobody.
 * @throws AppError 401 `invalid_key`, 429 `too_many_attempts` after too many wrong keys from one address
 */
export async function keyUser(event: H3Event, db: Db): Promise<CurrentUser | null> {
  const token = bearerToken(event)
  if (token === undefined) return null
  const ip = ipOf(event)
  const wait = keyFailures.retryAfter(ip)
  if (wait) throw tooManyAttempts(wait, 'app.errors.tooManyKeyAttempts')
  const user = await userForKey(db, token)
  if (!user) { keyFailures.fail(ip); throw new AppError(401, 'invalid_key', t('app.errors.invalidKey')) }
  keyFailures.reset(ip)
  return user
}

/**
 * The person behind a request: a session (a browser's cookie, or an app's `Bearer ows_…`, with
 * the same idle, lock and expiry rules) or an API key (`Bearer ow_…`), which acts as its owner
 * with the key's permissions.
 */
export async function requestUser(event: H3Event, db: Db): Promise<CurrentUser | null> {
  const bearer = bearerToken(event)
  if (bearer !== undefined && !isSessionToken(bearer)) return keyUser(event, db)
  return userForSession(db, sessionToken(event))
}

/**
 * A route for someone signed in: a browser session or an API key.
 * @param options.can the permission the route needs
 * @throws AppError 401 `unauthorized` when nobody is signed in, 401 `locked` on a locked station (unless `whileLocked`), 403 `person_only` for a key on a `person` route, 403 `password_change_required` until a temporary password is replaced (unless `beforePasswordChange`), 403 `forbidden` without `can`
 */
export function defineApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined, P extends z.ZodType | undefined = undefined>(
  options: Options<CurrentUser, Q, B, P, R> & {
    can?: Permission
    /** Only a person in the app, never an API key: PIN signatures and accounts. */
    person?: true
    /** Allowed while the station is locked: choosing who unlocks it, and the PIN that does. */
    whileLocked?: true
    /** Allowed before a temporary password is replaced: only replacing it. */
    beforePasswordChange?: true
  },
) {
  return build(options, async (event, db) => {
    const user = await requestUser(event, db)
    if (!user) throw unauthorized()
    if (user.locked && !options.whileLocked) throw new AppError(401, 'locked', t('app.errors.locked'))
    if (options.person && user.via) throw new AppError(403, 'person_only', t('app.errors.personOnly'))
    if (user.mustChangePassword && !options.beforePasswordChange) throw new AppError(403, 'password_change_required', t('app.errors.passwordChangeRequired'))
    if (options.can && !user.permissions.includes(options.can)) throw forbidden()
    return user
  })
}

/** A route that works before sign-in (sign-in itself, invites, first setup); `user` is the session's person (cookie or `Bearer ows_…`) or null. API keys aren't read here. */
export function definePublicApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined, P extends z.ZodType | undefined = undefined>(
  options: Options<CurrentUser | null, Q, B, P, R>,
) {
  return build(options, (event, db) => userForSession(db, sessionToken(event)))
}

function build<U, R>(
  options: { query?: z.ZodType | undefined; body?: z.ZodType | undefined; params?: z.ZodType | undefined; handler: (ctx: Context<U, never, never, never>) => R | Promise<R> },
  resolveUser: (event: H3Event, db: Db) => Promise<U>,
) {
  return defineEventHandler(async (event) => {
    const db = useDb()
    try {
      // Errors before anyone is known (a wrong key, a locked station) speak the ward's language.
      const user = await runAs(db, null, () => resolveUser(event, db))
      return await runAs(db, user as CurrentUser | null, async () => {
        const params = options.params ? parseInput(options.params, getRouterParams(event)) : undefined
        const query = options.query ? parseInput(options.query, getQuery(event)) : undefined
        const body = options.body ? parseInput(options.body, await readBody(event)) : undefined
        return await options.handler({ event, db, user, query, body, params } as Context<U, never, never, never>)
      })
    } catch (error) {
      return failure(event, error) as never
    }
  })
}

/**
 * Every failure of an /api route answers the same way, for the app, scripts and other apps:
 * the status, and `{ errors: [{ field, code, message }] }` at the top of the body.
 * A body that isn't JSON is 400 `bad_json`; anything unexpected is 500 `server_error`, logged
 * here and never sent with its details; 429 says when to try again in `Retry-After`.
 */
export function failure(event: H3Event, error: unknown): ApiErrorBody {
  const known = error instanceof AppError ? error : fromHttp(error)
  if (!known) console.error(error)
  const status = known?.status ?? 500
  setResponseStatus(event, status, known?.code ?? 'server_error')
  if (known instanceof TooManyAttempts) setResponseHeader(event, 'retry-after', known.retryAfter)
  if (!known) return errorBody(null, 'server_error', t('app.errors.internal'))
  return { errors: known instanceof ValidationError ? known.errors : [{ field: known.field ?? null, code: known.code, message: known.message }] }
}

/** A reply of one error, as `failure` and the catch-all for unknown paths send it. */
export const errorBody = (field: string | null, code: string, message: string): ApiErrorBody => ({ errors: [{ field, code, message }] })

/** h3's own refusals (a body that isn't JSON) in OpenWard's words; null for anything else. */
function fromHttp(error: unknown): AppError | null {
  if (!isError(error) || error.statusCode >= 500) return null
  if (error.statusCode === 400) return new AppError(400, 'bad_json', t('app.errors.badJson'))
  if (error.statusCode === 404) return new AppError(404, 'not_found', t('app.errors.noRoute'))
  return new AppError(400, 'bad_request', error.message)
}
