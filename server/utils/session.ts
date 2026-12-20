import type { H3Event } from 'h3'
import { SESSION_IDLE_MS, endSession } from '../services/sessions'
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

/** The session token from this browser's cookie, if it has one. */
export const readSessionToken = (event: H3Event) => getCookie(event, COOKIE)

/** Gives this browser the session's cookie, kept as long as a session may stay idle. */
export function writeSessionToken(event: H3Event, token: string) {
  setCookie(event, COOKIE, token, cookieOptions(event, Math.floor(SESSION_IDLE_MS / 1000)))
}

/**
 * Hand this browser to a new session (another person by PIN): the session it had ends, the new one's cookie is set.
 * @param token the new session's token, from `switchUser`
 */
export async function beginSession(event: H3Event, token: string): Promise<void> {
  await endSession(useDb(), readSessionToken(event))
  writeSessionToken(event, token)
}

const STATION = 'ow_station'
const TWO_YEARS = 2 * 365 * 24 * 3600

/** The key that makes this browser a ward station (Settings › Пости). Long-lived; revoked on the server. */
export const readStationToken = (event: H3Event) => getCookie(event, STATION)

/** Makes this browser a station: its key in a cookie kept for two years. */
export function writeStationToken(event: H3Event, token: string) {
  setCookie(event, STATION, token, cookieOptions(event, TWO_YEARS))
}

/** Removes the station key from this browser, when the station it was is revoked from it. */
export const clearStationToken = (event: H3Event) => deleteCookie(event, STATION, { path: '/' })

/** Signs this browser out: the session cookie is removed. */
export const clearSessionToken = (event: H3Event) => deleteCookie(event, COOKIE, { path: '/' })

/** The browser's user agent, cut to 200 characters, as stored with a session. */
export const userAgentOf = (event: H3Event) => getRequestHeader(event, 'user-agent')?.slice(0, 200) ?? null
