import { t } from '#shared/i18n'
import type { UserId } from '#shared/ids'
import type { CurrentUser, DeviceRow, SessionClient, SessionGrant } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import type { Db } from '../db/client'
import { isStale } from '../utils/touch'
import { audit, type Actor } from './audit'
import { notFound } from './errors'
import { randomToken, sha256 } from './secrets'
import { getSecurity } from './settings'
import { toCurrentUser } from './users'

/** A shift is about 12 hours; a session ends after 12 hours without activity. */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000

/**
 * Every session token starts with this, so a Bearer token is told apart from an API key (`ow_`)
 * before any lookup. Sessions from before it was added have none and still work by cookie.
 */
export const SESSION_PREFIX = 'ows_'

/** How many characters of a session's stored hash name it in «Мої пристрої». */
const DEVICE_ID_LENGTH = 16

/**
 * Starts a session for a person. Only the token's hash is stored.
 * @returns the token, for the cookie or the app (`grantSession`)
 */
export async function createSession(db: Db, userId: UserId, userAgent: string | null, now = new Date()): Promise<string> {
  const token = `${SESSION_PREFIX}${randomToken()}`
  await db.insertInto('sessions').values({
    id: sha256(token),
    user_id: userId,
    created_at: now.toISOString(),
    last_seen_at: now.toISOString(),
    expires_at: new Date(now.getTime() + SESSION_IDLE_MS).toISOString(),
    user_agent: userAgent,
  }).execute()
  return token
}

/**
 * Notes where a new session is used and says until when it lasts unused.
 * @param token the token `createSession` returned
 * @param client `app` when it goes back in the reply's body, `web` for a cookie
 */
export async function grantSession(db: Db, token: string, client: SessionClient): Promise<SessionGrant> {
  const row = await db.updateTable('sessions').set({ client }).where('id', '=', sha256(token)).returning('expires_at').executeTakeFirstOrThrow()
  return { token, expiresAt: row.expires_at }
}

/**
 * The signed-in person for a session token (a cookie or `Bearer ows_…`), extending the session
 * while it's used. A session left idle longer than the ward's lock time comes back `locked`:
 * until someone types a PIN, the API refuses everything but switching (see `defineApi`'s `whileLocked`).
 * An expired session, or one of a disabled account, is deleted and reads as nobody.
 */
export async function userForSession(db: Db, token: string | undefined, now = new Date()): Promise<CurrentUser | null> {
  if (!token) return null
  const id = sha256(token)
  const row = await db.selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .selectAll('users')
    .select(['sessions.expires_at as expiresAt', 'sessions.last_seen_at as lastSeenAt', 'sessions.locked_at as lockedAt'])
    .where('sessions.id', '=', id)
    .executeTakeFirst()
  if (!row) return null
  if (row.expiresAt <= now.toISOString() || row.active !== 1) {
    await db.deleteFrom('sessions').where('id', '=', id).execute()
    return null
  }
  const security = await getSecurity(db)
  const idle = now.getTime() - Date.parse(row.lastSeenAt)
  let locked = row.lockedAt !== null
  if (!locked && security.lockAfterMinutes > 0 && idle > security.lockAfterMinutes * 60_000) {
    await db.updateTable('sessions').set({ locked_at: now.toISOString() }).where('id', '=', id).execute()
    locked = true
  }
  if (isStale(row.lastSeenAt, now)) {
    await db.updateTable('sessions')
      .set({ last_seen_at: now.toISOString(), expires_at: new Date(now.getTime() + SESSION_IDLE_MS).toISOString() })
      .where('id', '=', id).execute()
  }
  return { ...toCurrentUser(row, security.pinLength), ...(locked ? { locked } : {}) }
}

/** Lock the station now (the app does this when it has been left idle): only a PIN opens it again. */
export async function lockSession(db: Db, token: string | undefined, now = new Date()): Promise<Reply> {
  if (token) await db.updateTable('sessions').set({ locked_at: now.toISOString() }).where('id', '=', sha256(token)).execute()
  return { message: t('app.session.locked') }
}

/** Ends one session, without a word: when another takes its place (`beginSession`). */
export async function endSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.deleteFrom('sessions').where('id', '=', sha256(token)).execute()
}

/** Signs this browser or app out. Signing out with no session is not an error. */
export async function signOut(db: Db, token: string | undefined): Promise<Reply> {
  await endSession(db, token)
  return { message: t('app.session.signedOut') }
}

/** Signs a person out everywhere (account turned off, password reset). */
export async function endAllSessions(db: Db, userId: UserId): Promise<void> {
  await db.deleteFrom('sessions').where('user_id', '=', userId).execute()
}

/**
 * A person's open sessions, the most recently used first: browsers and apps they are signed in on.
 * @param currentToken the session the request came with, marked `current`
 */
export async function listDevices(db: Db, userId: UserId, currentToken: string | undefined, now = new Date()): Promise<DeviceRow[]> {
  const current = currentToken ? sha256(currentToken) : null
  const rows = await db.selectFrom('sessions').select(['id', 'client', 'user_agent', 'created_at', 'last_seen_at'])
    .where('user_id', '=', userId).where('expires_at', '>', now.toISOString())
    .orderBy('last_seen_at', 'desc').execute()
  return rows.map((r) => ({
    id: r.id.slice(0, DEVICE_ID_LENGTH),
    client: r.client === 'app' ? 'app' : 'web',
    userAgent: r.user_agent,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    current: r.id === current,
  }))
}

/**
 * Signs one of a person's own devices out: a lost phone, a browser left signed in.
 * @param id the device's id from `listDevices`
 * @throws AppError 404 `not_found` for a session that isn't this person's or has ended
 */
export async function endDevice(db: Db, actor: Actor, id: string, now = new Date()): Promise<Reply> {
  const rows = await db.selectFrom('sessions').select(['id', 'client']).where('user_id', '=', actor.id as UserId).execute()
  const row = id.length === DEVICE_ID_LENGTH ? rows.find((r) => r.id.startsWith(id)) : undefined
  if (!row) throw notFound(t('account.devices.noun'))
  await db.deleteFrom('sessions').where('id', '=', row.id).execute()
  await audit(db, { userId: actor.id, action: 'end_session', object: 'user', objectId: actor.id, data: { client: row.client ?? 'web' } }, now)
  return { message: t('account.devices.ended') }
}
