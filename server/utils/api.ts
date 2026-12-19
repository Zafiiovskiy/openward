import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { Permission } from '#shared/permissions'
import type { CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { userForSession } from '../services/auth'
import { AppError, forbidden, unauthorized } from '../services/errors'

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

export function defineApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined, P extends z.ZodType | undefined = undefined>(
  options: Options<CurrentUser, Q, B, P, R> & { can?: Permission },
) {
  return build(options, async (event, db) => {
    const user = await userForSession(db, readSessionToken(event))
    if (!user) throw unauthorized()
    if (options.can && !user.permissions.includes(options.can)) throw forbidden()
    return user
  })
}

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
    try {
      const user = await resolveUser(event, db)
      const params = options.params ? parse(options.params, getRouterParams(event)) : undefined
      const query = options.query ? parse(options.query, getQuery(event)) : undefined
      const body = options.body ? parse(options.body, await readBody(event)) : undefined
      return await options.handler({ event, db, user, query, body, params } as Context<U, never, never, never>)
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
function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  throw new ValidationError(result.error.issues.map((issue) => ({ field: issue.path.join('.') || null, code: issue.code, message: issue.message })))
}

class ValidationError extends AppError {
  constructor(readonly errors: { field: string | null; code: string; message: string }[]) {
    super(422, 'invalid_input', errors[0]?.message ?? 'Перевірте введені дані.', errors[0]?.field ?? undefined)
  }
}
