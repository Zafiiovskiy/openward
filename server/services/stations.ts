import { newId, type StationId, type UserId } from '#shared/ids'
import { t } from '#shared/i18n'
import type { Reply } from '#shared/types/reply'
import type { CurrentUser, StationUser } from '#shared/types/auth'
import type { StationRow, ThisStation } from '#shared/types/stations'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError, notFound } from './errors'
import { randomToken, sha256 } from './secrets'
import { stationUsers } from './users'
import { isStale } from '../utils/touch'

/**
 * Station computers. A ward PC is made a station once, by an administrator in its own browser:
 * the browser gets a long-lived key (a cookie, or `X-OpenWard-Station` from a ward tablet's app;
 * only its hash is stored here). A station opens
 * straight to "Хто працює?" and a PIN signs in; every other device needs a login and password.
 * A station is not a person: it can't do anything by itself, it only lets people sign in by PIN.
 */

/**
 * Registers this browser as a station.
 * @returns `{ id, token, message }`: the token goes into the browser's cookie and is stored only as a hash
 */
export async function registerStation(db: Db, actor: Actor, name: string, now = new Date()) {
  const token = randomToken(32)
  const id = newId('station')
  await db.insertInto('stations').values({
    id, name, token_hash: sha256(token), created_by: actor.id as UserId, created_at: now.toISOString(), last_seen_at: null, revoked_at: null,
  }).execute()
  await audit(db, { userId: actor.id, action: 'register', object: 'station', objectId: id, data: { name } }, now)
  return { id, token, message: t('station.registered', { name }) }
}

/** The station behind a browser's key, if it is one and not revoked. Touches "last used" at most once a minute. */
export async function stationForToken(db: Db, token: string | undefined, now = new Date()): Promise<ThisStation | null> {
  if (!token) return null
  const row = await db.selectFrom('stations').select(['id', 'name', 'last_seen_at']).where('token_hash', '=', sha256(token)).where('revoked_at', 'is', null).executeTakeFirst()
  if (!row) return null
  if (isStale(row.last_seen_at, now)) {
    await db.updateTable('stations').set({ last_seen_at: now.toISOString() }).where('id', '=', row.id).execute()
  }
  return { id: row.id, name: row.name }
}

/**
 * Every station, the revoked ones last, with who added it.
 * @param currentToken the key of the station this request came from, marked `current`
 */
export async function listStations(db: Db, currentToken: string | undefined = undefined): Promise<StationRow[]> {
  const currentId = (await stationForToken(db, currentToken))?.id ?? null
  const rows = await db.selectFrom('stations').innerJoin('users', 'users.id', 'stations.created_by')
    .select(['stations.id', 'stations.name', 'stations.created_at', 'stations.last_seen_at', 'stations.revoked_at', 'users.name as createdBy'])
    .orderBy('stations.revoked_at').orderBy('stations.name').execute()
  return rows.map((r) => ({
    id: r.id, name: r.name, createdBy: r.createdBy, createdAt: r.created_at, lastSeenAt: r.last_seen_at, revoked: r.revoked_at !== null, current: r.id === currentId,
  }))
}

/**
 * The station's browser goes back to signing in with a password. Revoking one already revoked changes nothing.
 * @param currentToken the key of the station this request came from
 * @returns `{ message, current }`: `current` when it was this very station, whose key should then be forgotten
 */
export async function revokeStation(db: Db, actor: Actor, id: string, currentToken: string | undefined = undefined, now = new Date()): Promise<Reply & { current: boolean }> {
  const row = await db.selectFrom('stations').select(['id', 'name', 'revoked_at', 'token_hash']).where('id', '=', id as StationId).executeTakeFirst()
  if (!row) throw notFound({ message: t('station.notFound') })
  if (!row.revoked_at) {
    await db.updateTable('stations').set({ revoked_at: now.toISOString() }).where('id', '=', row.id).execute()
    await audit(db, { userId: actor.id, action: 'revoke', object: 'station', objectId: row.id, data: { name: row.name } }, now)
  }
  return { message: t('station.revoked', { name: row.name }), current: Boolean(currentToken) && row.token_hash === sha256(currentToken ?? '') }
}

/**
 * The station behind this browser's key, for the routes that work before sign-in only on a station.
 * @throws AppError 403 `not_station` when the browser isn't one: then people sign in with a password
 */
export async function requireStation(db: Db, token: string | undefined, now = new Date()): Promise<ThisStation> {
  const station = await stationForToken(db, token, now)
  if (!station) throw new AppError(403, 'not_station', t('station.notStation'))
  return station
}

/**
 * The people who can sign in with a PIN (names, roles and PIN lengths only), for a station before
 * anyone signs in or for a signed-in device switching person (also while it is locked).
 * @param from the session's person, if any, and the station key the request came with
 * @throws AppError 403 `not_station` with neither
 */
export async function stationPeople(db: Db, from: { user: CurrentUser | null; stationToken: string | undefined }, now = new Date()): Promise<StationUser[]> {
  if (!from.user) await requireStation(db, from.stationToken, now)
  return stationUsers(db)
}
