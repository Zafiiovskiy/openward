import { newId, type StationId, type UserId } from '#shared/ids'
import { t } from '#shared/i18n'
import type { CurrentUser } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import type { StationRow, ThisStation } from '#shared/types/stations'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, notFound } from './errors'
import { randomToken, sha256 } from './secrets'
import { isStale } from '../utils/touch'

/**
 * Station computers. A ward PC is made a station once, by an administrator in its own browser:
 * the browser gets a long-lived key (a cookie; only its hash is stored here). A station opens
 * straight to "Хто працює?" and a PIN signs in; every other device needs a login and password.
 * A station is not a person: it can't do anything by itself, it only lets people sign in by PIN.
 *
 * Registers this browser as a station.
 * @returns `{ id, token, message }`: the token goes into the browser's cookie and is stored only as a hash
 */
export async function registerStation(db: Db, user: CurrentUser, name: string) {
  const token = randomToken(32)
  const id = newId('station')
  await db.insertInto('stations').values({
    id, name, token_hash: sha256(token), created_by: user.id as UserId, created_at: new Date().toISOString(), last_seen_at: null, revoked_at: null,
  }).execute()
  await audit(db, { userId: user.id, action: 'register', object: 'station', objectId: id, data: { name } })
  return { id, token, message: t('station.registered', { name }) }
}

/**
 * The station behind a browser's key, if it is one and not revoked. Touches "last used" at most once a minute.
 * @param now the clock
 */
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
 * @param currentId the station this browser is, marked `current`
 */
export async function listStations(db: Db, currentId: string | null = null): Promise<StationRow[]> {
  const rows = await db.selectFrom('stations').innerJoin('users', 'users.id', 'stations.created_by')
    .select(['stations.id', 'stations.name', 'stations.created_at', 'stations.last_seen_at', 'stations.revoked_at', 'users.name as createdBy'])
    .orderBy('stations.revoked_at').orderBy('stations.name').execute()
  return rows.map((r) => ({
    id: r.id, name: r.name, createdBy: r.createdBy, createdAt: r.created_at, lastSeenAt: r.last_seen_at, revoked: r.revoked_at !== null, current: r.id === currentId,
  }))
}

/** The station's browser goes back to signing in with a password. Revoking one already revoked changes nothing. */
export async function revokeStation(db: Db, user: CurrentUser, id: string): Promise<Reply> {
  const row = await db.selectFrom('stations').select(['id', 'name', 'revoked_at']).where('id', '=', id as StationId).executeTakeFirst()
  if (!row) throw notFound({ message: t('station.notFound') })
  if (!row.revoked_at) {
    await db.updateTable('stations').set({ revoked_at: new Date().toISOString() }).where('id', '=', row.id).execute()
    await audit(db, { userId: user.id, action: 'revoke', object: 'station', objectId: row.id, data: { name: row.name } })
  }
  return { message: t('station.revoked', { name: row.name }) }
}

/**
 * The station behind this browser's key, for the routes that work before sign-in only on a station.
 * @throws AppError 403 `not_station` when the browser isn't one: then people sign in with a password
 */
export async function requireStation(db: Db, token: string | undefined): Promise<ThisStation> {
  const station = await stationForToken(db, token)
  if (!station) throw new AppError(403, 'not_station', t('station.notStation'))
  return station
}
