import type { H3Event } from 'h3'
import { BEARER, CLIENT_HEADER, STATION_HEADER, type SessionClient, type SessionGrant } from '#shared/types/auth'
import { SESSION_IDLE_MS, SESSION_PREFIX, endSession, grantSession } from '../services/sessions'
import { useDb } from './db'

const COOKIE = 'ow_session'

/**
 * How OpenWard's cookies are set: not readable by scripts, sent on the site's own links, secure
 * when the browser came over HTTPS.
 * @param maxAge seconds the browser keeps it
 */
function cookieOptions(event: H3Event, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    // Behind Caddy the request reaches OpenWard as http; the proxy says what the browser used.
    secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https',
    path: '/',
    maxAge,
  }
}

/** The token after `Authorization: Bearer`, whatever kind it is. */
export function bearerToken(event: H3Event): string | undefined {
  const header = getRequestHeader(event, 'authorization')
  return header?.startsWith(BEARER) ? header.slice(BEARER.length).trim() : undefined
}

/** True for a session token (`ows_…`), as an app sends it; API keys start with `ow_`. */
export const isSessionToken = (token: string) => token.startsWith(SESSION_PREFIX)

/** The session this request came with: an app's `Authorization: Bearer ows_…`, else the browser's cookie. */
export function sessionToken(event: H3Event): string | undefined {
  const bearer = bearerToken(event)
  return bearer && isSessionToken(bearer) ? bearer : getCookie(event, COOKIE)
}

/** `app` when a native app asks for its session token in the reply (`X-OpenWard-Client: app`), else `web`. */
export const clientOf = (event: H3Event): SessionClient => getRequestHeader(event, CLIENT_HEADER)?.trim().toLowerCase() === 'app' ? 'app' : 'web'

/**
 * Hands a new session to whoever asked: an app gets `{ token, expiresAt }` to put in the reply,
 * a browser gets the cookie (and an empty object).
 * @param token the new session's token
 */
export async function grantTo(event: H3Event, token: string): Promise<Partial<SessionGrant>> {
  const client = clientOf(event)
  const grant = await grantSession(useDb(), token, client)
  if (client === 'app') return grant
  setCookie(event, COOKIE, token, cookieOptions(event, Math.floor(SESSION_IDLE_MS / 1000)))
  return {}
}

/**
 * Hand this browser or app to a new session (another person by PIN): the session it had ends,
 * whichever way it came, and the new one is granted.
 * @param token the new session's token, from `switchUser`
 */
export async function beginSession(event: H3Event, token: string): Promise<Partial<SessionGrant>> {
  await endSession(useDb(), sessionToken(event))
  return grantTo(event, token)
}

/** Signs this browser out: the session cookie is removed. */
export const clearSessionToken = (event: H3Event) => deleteCookie(event, COOKIE, { path: '/' })

const STATION = 'ow_station'
const TWO_YEARS = 2 * 365 * 24 * 3600

/** The key that makes this device a ward station (Settings › Пости): a tablet app's `X-OpenWard-Station`, else the browser's cookie. */
export const stationToken = (event: H3Event): string | undefined => getRequestHeader(event, STATION_HEADER)?.trim() || getCookie(event, STATION)

/**
 * Makes this device a station: an app gets the key in the reply, a browser keeps it in a cookie for two years.
 * @returns `{ token }` for an app, nothing for a browser
 */
export function grantStation(event: H3Event, token: string): { token?: string } {
  if (clientOf(event) === 'app') return { token }
  setCookie(event, STATION, token, cookieOptions(event, TWO_YEARS))
  return {}
}

/** Removes the station key from this browser, when the station it was is revoked from it. */
export const clearStationToken = (event: H3Event) => deleteCookie(event, STATION, { path: '/' })

/** The browser's user agent, cut to 200 characters, as stored with a session. */
export const userAgentOf = (event: H3Event) => getRequestHeader(event, 'user-agent')?.slice(0, 200) ?? null

/** The address a request came from (the proxy's `X-Forwarded-For` behind Caddy), for counting wrong attempts. */
export const ipOf = (event: H3Event) => getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
