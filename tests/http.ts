import { vi } from 'vitest'
import type { Db } from '../server/db/client'

/** A request as the route files see it through h3, and what they answered besides the body. */
export interface FakeEvent {
  method: string
  headers: Record<string, string>
  cookies: Record<string, string>
  body?: unknown
  params?: Record<string, string>
  query?: Record<string, string>
  ip?: string
  status?: number
  responseHeaders: Record<string, unknown>
  /** Cookies the reply set (a value) or removed (null). */
  setCookies: Record<string, string | null>
}

/** A body that isn't JSON: `readBody` refuses it the way h3 does. */
export const BAD_JSON = Symbol('bad json')

/**
 * A request for `call`.
 * @param init headers (lower-case names), cookies, body, route params
 */
export const fakeEvent = (init: Partial<Omit<FakeEvent, 'responseHeaders' | 'setCookies'>> = {}): FakeEvent => ({
  method: 'GET', headers: {}, cookies: {}, responseHeaders: {}, setCookies: {}, ...init,
})

/**
 * Puts in place what Nitro auto-imports for server code (h3's request helpers, `useDb`, and
 * OpenWard's own `server/utils`), so route files can be imported and called in a test.
 * Call before importing a route; `vi.mock("../server/utils/db", …)` must give the same `db`.
 */
export async function stubNitro(db: () => Db): Promise<void> {
  const h3 = {
    defineEventHandler: (handler: unknown) => handler,
    defineNitroPlugin: (plugin: unknown) => plugin,
    useDb: db,
    getRequestHeader: (e: FakeEvent, name: string) => e.headers[name.toLowerCase()],
    getCookie: (e: FakeEvent, name: string) => e.cookies[name],
    setCookie: (e: FakeEvent, name: string, value: string) => { e.cookies[name] = value; e.setCookies[name] = value },
    deleteCookie: (e: FakeEvent, name: string) => { e.cookies = Object.fromEntries(Object.entries(e.cookies).filter(([k]) => k !== name)); e.setCookies[name] = null },
    getRequestProtocol: () => 'https',
    getRequestIP: (e: FakeEvent) => e.ip ?? '10.0.0.1',
    getRouterParams: (e: FakeEvent) => e.params ?? {},
    getQuery: (e: FakeEvent) => e.query ?? {},
    readBody: async (e: FakeEvent) => {
      if (e.body === BAD_JSON) throw Object.assign(new Error('Invalid JSON body'), { statusCode: 400, h3: true })
      return e.body
    },
    setResponseStatus: (e: FakeEvent, code: number) => { e.status = code },
    setResponseHeader: (e: FakeEvent, name: string, value: unknown) => { e.responseHeaders[name] = value },
    isError: (error: unknown) => typeof error === 'object' && error !== null && 'h3' in error,
  }
  for (const [name, value] of Object.entries(h3)) vi.stubGlobal(name, value)
  for (const [name, value] of Object.entries({ ...(await import('../server/utils/session')), ...(await import('../server/utils/api')) })) vi.stubGlobal(name, value)
}

/**
 * Calls a route file's handler as Nitro would.
 * @param path the file under server/api, like `auth/login.post`
 * @returns the reply's body; `event.status` is set when it isn't 200
 */
export async function call(path: string, event: FakeEvent): Promise<unknown> {
  const route = (await import(/* @vite-ignore */ new URL(`../server/api/${path}.ts`, import.meta.url).pathname)) as { default: (event: FakeEvent) => Promise<unknown> }
  return route.default(event)
}
