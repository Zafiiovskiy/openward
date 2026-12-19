import type { H3Event } from 'h3'
import { SESSION_IDLE_MS } from '../services/auth'

const COOKIE = 'ow_session'

export const readSessionToken = (event: H3Event) => getCookie(event, COOKIE)

export function writeSessionToken(event: H3Event, token: string) {
  setCookie(event, COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getRequestProtocol(event) === 'https',
    path: '/',
    maxAge: Math.floor(SESSION_IDLE_MS / 1000),
  })
}

export const clearSessionToken = (event: H3Event) => deleteCookie(event, COOKIE, { path: '/' })

export const userAgentOf = (event: H3Event) => getRequestHeader(event, 'user-agent')?.slice(0, 200) ?? null
