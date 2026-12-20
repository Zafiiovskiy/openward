import { t } from '#shared/i18n'
import { newId, type ApiKeyId, type UserId } from '#shared/ids'
import { NOT_FOR_KEYS, PATIENT_DATA, type Permission } from '#shared/permissions'
import type { ApiKeyRow, CurrentUser } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import { DAY_MS } from '#shared/utils/dates'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError, forbidden, notFound } from './errors'
import { randomToken, sha256 } from './secrets'
import { getSecurity } from './settings'
import { parsePermissions, toCurrentUser } from './users'
import { isStale } from '../utils/touch'

/**
 * API keys let scripts and AI agents (through MCP) use OpenWard with a person's rights, cut
 * down to what the key allows. Only the hash is stored; the key is shown once. A key acts as
 * its owner: if the owner loses a permission or is turned off, so does the key.
 */

/** Every key starts with this, so a token that isn't one is turned away before any lookup. */
export const KEY_PREFIX = 'ow_'

/**
 * A new key for `owner`, with at most the owner's own permissions.
 * @param owner the person the key will act for, with the permissions they have
 * @param input.patientData whether the key may read patient data; permissions that do need it
 * @param input.expiresInDays null for a key that doesn't expire
 * @returns `{ id, token, message }`: the token is shown once and stored only as a hash
 * @throws AppError 403 `forbidden` for a permission the owner hasn't, 422 `patient_data` for a permission that reads patient data without `patientData`
 */
export async function createKey(db: Db, owner: Pick<CurrentUser, 'id' | 'permissions'>, input: { name: string; permissions: Permission[]; patientData: boolean; expiresInDays: 30 | 90 | 365 | null }, now = new Date()) {
  const missing = input.permissions.filter((p) => !owner.permissions.includes(p))
  if (missing.length) throw forbidden({ message: t('admin.keys.errors.notYours'), field: 'permissions' })
  if (!input.patientData && input.permissions.some((p) => PATIENT_DATA.includes(p))) throw new AppError(422, 'patient_data', t('admin.keys.errors.patientDataShort'), 'patientData')
  const token = `${KEY_PREFIX}${randomToken(32)}`
  const id = newId('apiKey')
  await db.insertInto('api_keys').values({
    id, name: input.name, token_hash: sha256(token), prefix: token.slice(0, 10), owner_id: owner.id as UserId,
    permissions: JSON.stringify(input.permissions), patient_data: input.patientData ? 1 : 0, created_at: now.toISOString(),
    last_used_at: null, expires_at: input.expiresInDays ? new Date(now.getTime() + input.expiresInDays * DAY_MS).toISOString() : null, revoked_at: null,
  }).execute()
  await audit(db, { userId: owner.id, action: 'create', object: 'api_key', objectId: id, data: { name: input.name, permissions: input.permissions, patientData: input.patientData } }, now)
  return { id: id as string, token, message: t('admin.keys.created', { name: input.name }) }
}

/** Every key, newest first, with its owner; never the token. */
export async function listKeys(db: Db): Promise<ApiKeyRow[]> {
  const rows = await db.selectFrom('api_keys').innerJoin('users', 'users.id', 'api_keys.owner_id')
    .selectAll('api_keys').select('users.name as owner').orderBy('api_keys.created_at', 'desc').execute()
  return rows.map((r) => ({
    id: r.id, name: r.name, prefix: r.prefix, owner: r.owner, permissions: parsePermissions(r.permissions), patientData: r.patient_data === 1,
    createdAt: r.created_at, lastUsedAt: r.last_used_at, expiresAt: r.expires_at, revoked: r.revoked_at !== null,
  }))
}

/**
 * Stops a key at once.
 * @throws AppError 404 for an unknown or already revoked key
 */
export async function revokeKey(db: Db, actor: Actor, id: string, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('api_keys').select(['id', 'name']).where('id', '=', id as ApiKeyId).where('revoked_at', 'is', null).executeTakeFirst()
  if (!row) throw notFound(t('admin.nouns.key'))
  await db.updateTable('api_keys').set({ revoked_at: now.toISOString() }).where('id', '=', row.id).execute()
  await audit(db, { userId: actor.id, action: 'revoke', object: 'api_key', objectId: row.id, data: { name: row.name } }, now)
  return { message: t('admin.keys.revoked', { name: row.name }) }
}

/**
 * The person a key acts for, with the key's permissions (never those no key may have, nor patient
 * data unless the key is marked for it); null for an unknown, revoked or expired key or a disabled owner.
 * PIN length and `pinOutdated` follow the ward's setting, as for a session.
 */
export async function userForKey(db: Db, token: string, now = new Date()): Promise<CurrentUser | null> {
  if (!token.startsWith(KEY_PREFIX)) return null
  const row = await db.selectFrom('api_keys').innerJoin('users', 'users.id', 'api_keys.owner_id')
    .selectAll('users')
    .select(['api_keys.id as keyId', 'api_keys.name as keyName', 'api_keys.permissions as keyPermissions', 'api_keys.patient_data as patientData',
      'api_keys.expires_at as expiresAt', 'api_keys.revoked_at as revokedAt', 'api_keys.last_used_at as lastUsedAt'])
    .where('api_keys.token_hash', '=', sha256(token)).executeTakeFirst()
  if (!row || row.revokedAt || row.active !== 1 || (row.expiresAt && row.expiresAt <= now.toISOString())) return null
  if (isStale(row.lastUsedAt, now)) {
    await db.updateTable('api_keys').set({ last_used_at: now.toISOString() }).where('id', '=', row.keyId).execute()
  }
  const person = toCurrentUser(row, (await getSecurity(db)).pinLength)
  const allowed = parsePermissions(row.keyPermissions)
  return {
    ...person,
    permissions: person.permissions.filter((p) => allowed.includes(p) && !NOT_FOR_KEYS.includes(p) && (row.patientData === 1 || !PATIENT_DATA.includes(p))),
    via: { keyId: row.keyId, keyName: row.keyName, patientData: row.patientData === 1 },
  }
}
