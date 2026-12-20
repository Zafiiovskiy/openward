import type { UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { isStale } from '../utils/touch'
import { randomToken, sha256 } from './secrets'
import { getSecurity } from './settings'
import { toCurrentUser } from './users'

/** A shift is about 12 hours; a session ends after 12 hours without activity. */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000

/**
 * Starts a session for a person. Only the token's hash is stored.
 * @returns the token, for the cookie
 */
export async function createSession(db: Db, userId: UserId, userAgent: string | null, now = new Date()): Promise<string> {
  const token = randomToken()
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
 * The signed-in person for a cookie token, extending the session while it's used. A session
 * left idle longer than the ward's lock time comes back `locked`: until someone types a PIN,
 * the API refuses everything but switching (see `defineApi`'s `whileLocked`).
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
export async function lockSession(db: Db, token: string | undefined, now = new Date()): Promise<void> {
  if (token) await db.updateTable('sessions').set({ locked_at: now.toISOString() }).where('id', '=', sha256(token)).execute()
}

/** Signs one browser out. */
export async function endSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.deleteFrom('sessions').where('id', '=', sha256(token)).execute()
}

/** Signs a person out everywhere (account turned off, password reset). */
export async function endAllSessions(db: Db, userId: UserId): Promise<void> {
  await db.deleteFrom('sessions').where('user_id', '=', userId).execute()
}
