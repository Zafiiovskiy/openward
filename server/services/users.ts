import type { Insertable, Selectable } from 'kysely'
import { isPermission, permissionsFor, type Permission } from '#shared/permissions'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
import type { CurrentUser, StationUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import type { UsersTable } from '../db/schema'
import { parseJson } from '../utils/json'
import { avatarsFor } from './profile'

type UserRow = Selectable<UsersTable>

/** A stored JSON list of permissions; anything unknown or unreadable is dropped. */
export function parsePermissions(json: string): Permission[] {
  try {
    const value = parseJson<unknown>(json, [])
    return Array.isArray(value) ? value.filter(isPermission) : []
  } catch {
    return []
  }
}

type NewUser = Pick<Insertable<UsersTable>, 'id' | 'name' | 'login' | 'role'>
  & Partial<Pick<Insertable<UsersTable>, 'password_hash' | 'pin_hash' | 'pin_length' | 'extra_permissions' | 'must_change_password'>>

/**
 * Add an account row. Unless given: no password or PIN, no extra permissions, active, and a
 * password to choose at the first sign-in.
 * @param db the database, or a transaction
 * @param user the id, name, login and role, and whatever differs from those defaults
 */
export async function insertUser(db: Db, user: NewUser, now = new Date()): Promise<void> {
  await db.insertInto('users').values({
    password_hash: null, pin_hash: null, pin_length: null, extra_permissions: '[]', active: 1, must_change_password: 1, created_at: now.toISOString(),
    ...user,
  }).execute()
}

/**
 * The person as the app and the API see them.
 * @param pinLength the ward's setting: the length a person without a PIN will choose, and the one an older PIN is `pinOutdated` against
 */
export function toCurrentUser(user: UserRow, pinLength: number = DEFAULT_PIN_LENGTH): CurrentUser {
  const own = user.pin_hash ? (user.pin_length ?? DEFAULT_PIN_LENGTH) : pinLength
  return {
    id: user.id,
    name: user.name,
    login: user.login,
    role: user.role,
    permissions: permissionsFor(user.role, parsePermissions(user.extra_permissions)),
    mustChangePassword: user.must_change_password === 1,
    hasPin: user.pin_hash !== null,
    pinLength: own,
    pinOutdated: user.pin_hash !== null && own !== pinLength,
  }
}

/** People who can take over a shared station with their PIN. */
export async function stationUsers(db: Db): Promise<StationUser[]> {
  const rows = await db.selectFrom('users').select(['id', 'name', 'role', 'pin_length'])
    .where('active', '=', 1).where('pin_hash', 'is not', null).where('must_change_password', '=', 0)
    .orderBy('name').execute()
  const avatars = await avatarsFor(db, rows.map((r) => r.id))
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, pinLength: r.pin_length ?? DEFAULT_PIN_LENGTH, avatar: avatars.get(r.id) ?? null }))
}
