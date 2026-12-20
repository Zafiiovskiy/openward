import type { H3Event } from 'h3'
import { SESSION_IDLE_MS } from '../services/auth'

const COOKIE = 'ow_session'

export const readSessionToken = (event: H3Event) => getCookie(event, COOKIE)

export function writeSessionToken(event: H3Event, token: string) {
  setCookie(event, COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Behind Caddy the request reaches OpenWard as http; the proxy says what the browser used.
    secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https',
    path: '/',
    maxAge: Math.floor(SESSION_IDLE_MS / 1000),
  })
}

const STATION = 'ow_station'
const TWO_YEARS = 2 * 365 * 24 * 3600

/** The key that makes this browser a ward station (Settings › Пости). Long-lived; revoked on the server. */
export const readStationToken = (event: H3Event) => getCookie(event, STATION)

export function writeStationToken(event: H3Event, token: string) {
  setCookie(event, STATION, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https',
    path: '/',
    maxAge: TWO_YEARS,
  })
}

export const clearStationToken = (event: H3Event) => deleteCookie(event, STATION, { path: '/' })

export const clearSessionToken = (event: H3Event) => deleteCookie(event, COOKIE, { path: '/' })

export const userAgentOf = (event: H3Event) => getRequestHeader(event, 'user-agent')?.slice(0, 200) ?? null
