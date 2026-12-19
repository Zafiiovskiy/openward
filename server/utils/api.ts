import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { Db } from '../db/client'

/**
 * Every API route goes through this: input is parsed with zod before the handler runs,
 * so handlers only ever see typed, valid data. The handler's return type flows to the
 * client through Nitro's typed routes, so `useFetch('/api/...')` is typed end to end.
 * Routes stay thin: parse, check access, call a service.
 */
interface ApiContext<Q, B> {
  event: H3Event
  db: Db
  query: Q
  body: B
}

interface ApiOptions<Q extends z.ZodType | undefined, B extends z.ZodType | undefined, R> {
  query?: Q
  body?: B
  handler: (ctx: ApiContext<Q extends z.ZodType ? z.infer<Q> : undefined, B extends z.ZodType ? z.infer<B> : undefined>) => R | Promise<R>
}

export function defineApi<R, Q extends z.ZodType | undefined = undefined, B extends z.ZodType | undefined = undefined>(options: ApiOptions<Q, B, R>) {
  return defineEventHandler(async (event) => {
    const query = options.query ? parseOrThrow(options.query, getQuery(event)) : undefined
    const body = options.body ? parseOrThrow(options.body, await readBody(event)) : undefined
    return options.handler({ event, db: useDb(), query, body } as ApiContext<never, never>)
  })
}

/** Errors are structured for people and agents: which field, what code, why. */
function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  throw createError({
    statusCode: 422,
    statusMessage: 'Invalid input',
    data: {
      errors: result.error.issues.map((issue) => ({ field: issue.path.join('.'), code: issue.code, message: issue.message })),
    },
  })
}
