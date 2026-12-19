import type { Selectable } from 'kysely'
import { newId, type UserId } from '#shared/ids'
import { isPermission, permissionsFor, type Permission } from '#shared/permissions'
import type { CurrentUser, StationUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import type { UsersTable } from '../db/schema'
import { audit } from './audit'
import { applyTemplate } from './templates'
import { AppError } from './errors'
import { AttemptLimiter } from './limiter'
import { hashSecret, randomToken, sha256, verifySecret } from './secrets'

/** A shift is about 12 hours; a session ends after 12 hours without activity. */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000

const loginLimiter = new AttemptLimiter()
const pinLimiter = new AttemptLimiter()

type UserRow = Selectable<UsersTable>

export function parsePermissions(json: string): Permission[] {
  try {
    const value: unknown = JSON.parse(json)
    return Array.isArray(value) ? value.filter(isPermission) : []
  } catch {
    return []
  }
}

export function toCurrentUser(user: UserRow): CurrentUser {
  return {
    id: user.id,
    name: user.name,
    login: user.login,
    role: user.role,
    permissions: permissionsFor(user.role, parsePermissions(user.extra_permissions)),
    mustChangePassword: user.must_change_password === 1,
    hasPin: user.pin_hash !== null,
  }
}

export async function needsSetup(db: Db): Promise<boolean> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()
  return Number(row.n) === 0
}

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

/** The signed-in person for a cookie token, extending the session while it's used. */
export async function userForSession(db: Db, token: string | undefined, now = new Date()): Promise<CurrentUser | null> {
  if (!token) return null
  const id = sha256(token)
  const row = await db.selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .selectAll('users')
    .select(['sessions.expires_at as expiresAt', 'sessions.last_seen_at as lastSeenAt'])
    .where('sessions.id', '=', id)
    .executeTakeFirst()
  if (!row) return null
  if (row.expiresAt <= now.toISOString() || row.active !== 1) {
    await db.deleteFrom('sessions').where('id', '=', id).execute()
    return null
  }
  // Touch at most once a minute to keep writes low.
  if (now.getTime() - Date.parse(row.lastSeenAt) > 60_000) {
    await db.updateTable('sessions')
      .set({ last_seen_at: now.toISOString(), expires_at: new Date(now.getTime() + SESSION_IDLE_MS).toISOString() })
      .where('id', '=', id).execute()
  }
  return toCurrentUser(row)
}

export async function endSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.deleteFrom('sessions').where('id', '=', sha256(token)).execute()
}

export async function endAllSessions(db: Db, userId: UserId): Promise<void> {
  await db.deleteFrom('sessions').where('user_id', '=', userId).execute()
}

const wrongLogin = () => new AppError(401, 'invalid_credentials', 'Неправильний логін або пароль.')

export async function login(db: Db, input: { login: string; password: string }, userAgent: string | null) {
  const wait = loginLimiter.retryAfter(input.login)
  if (wait) throw new AppError(429, 'too_many_attempts', `Забагато спроб. Спробуйте за ${Math.ceil(wait / 60)} хв.`)
  const user = await db.selectFrom('users').selectAll().where('login', '=', input.login).executeTakeFirst()
  if (!user || user.active !== 1 || !(await verifySecret(input.password, user.password_hash))) {
    loginLimiter.fail(input.login)
    throw wrongLogin()
  }
  loginLimiter.reset(input.login)
  await audit(db, { userId: user.id, action: 'login', object: 'user', objectId: user.id })
  return { token: await createSession(db, user.id, userAgent), user: toCurrentUser(user) }
}

/** People who can take over a shared station with their PIN. */
export async function stationUsers(db: Db): Promise<StationUser[]> {
  return db.selectFrom('users').select(['id', 'name', 'role'])
    .where('active', '=', 1).where('pin_hash', 'is not', null).where('must_change_password', '=', 0)
    .orderBy('name').execute()
}

/**
 * A witness for a controlled drug: another active person who may write off drugs, confirming
 * with their own PIN (wrong PINs count towards the same lock as switching user).
 */
export async function verifyWitness(db: Db, signerId: string, input: { witnessId: string | null; witnessPin: string | null }): Promise<UserId> {
  if (!input.witnessId) throw new AppError(422, 'witness_required', 'Для наркотичного препарату потрібен свідок.', 'witnessId')
  if (input.witnessId === signerId) throw new AppError(422, 'witness_self', 'Свідком має бути інша людина.', 'witnessId')
  const wait = pinLimiter.retryAfter(input.witnessId)
  if (wait) throw new AppError(429, 'too_many_attempts', `Забагато спроб. Спробуйте за ${Math.ceil(wait / 60)} хв.`, 'witnessPin')
  const w = await db.selectFrom('users').selectAll().where('id', '=', input.witnessId as UserId).executeTakeFirst()
  if (!w || w.active !== 1 || !toCurrentUser(w).permissions.includes('administrations.write')) throw new AppError(422, 'witness_not_allowed', 'Ця людина не може бути свідком списання.', 'witnessId')
  if (!input.witnessPin || !(await verifySecret(input.witnessPin, w.pin_hash))) {
    pinLimiter.fail(input.witnessId)
    throw new AppError(401, 'invalid_witness_pin', 'Неправильний PIN свідка.', 'witnessPin')
  }
  pinLimiter.reset(input.witnessId)
  return w.id
}

/** Switch the shared nurse-station PC to another person by their PIN. */
export async function switchUser(db: Db, input: { userId: string; pin: string }, userAgent: string | null) {
  const wait = pinLimiter.retryAfter(input.userId)
  if (wait) throw new AppError(429, 'too_many_attempts', `Забагато спроб. Спробуйте за ${Math.ceil(wait / 60)} хв.`)
  const user = await db.selectFrom('users').selectAll().where('id', '=', input.userId as UserId).executeTakeFirst()
  if (!user || user.active !== 1 || !(await verifySecret(input.pin, user.pin_hash))) {
    pinLimiter.fail(input.userId)
    throw new AppError(401, 'invalid_pin', 'Неправильний PIN.', 'pin')
  }
  pinLimiter.reset(input.userId)
  await audit(db, { userId: user.id, action: 'switch_user', object: 'user', objectId: user.id })
  return { token: await createSession(db, user.id, userAgent), user: toCurrentUser(user) }
}

/** Checks a PIN without switching: used to sign a write-off. */
export async function verifyPin(db: Db, userId: UserId, pin: string): Promise<boolean> {
  const user = await db.selectFrom('users').select('pin_hash').where('id', '=', userId).executeTakeFirst()
  return verifySecret(pin, user?.pin_hash ?? null)
}

/** First sign-in with a temporary password: choose a real password and a PIN. */
export async function completeFirstLogin(db: Db, userId: UserId, input: { password: string; pin: string }) {
  await db.updateTable('users').set({
    password_hash: await hashSecret(input.password),
    pin_hash: await hashSecret(input.pin),
    must_change_password: 0,
  }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'first_login', object: 'user', objectId: userId })
}

export async function changePin(db: Db, userId: UserId, pin: string) {
  await db.updateTable('users').set({ pin_hash: await hashSecret(pin) }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'change_pin', object: 'user', objectId: userId })
}

/** The very first account on a fresh install. Refused once anyone exists. */
export async function setupFirstAdmin(db: Db, input: { name: string; login: string; password: string; template: string }, userAgent: string | null) {
  if (!(await needsSetup(db))) throw new AppError(409, 'already_set_up', 'OpenWard уже налаштовано. Увійдіть зі своїм логіном.')
  const id = newId('user')
  await db.insertInto('users').values({
    id, name: input.name, login: input.login, password_hash: await hashSecret(input.password), pin_hash: null,
    role: 'admin', extra_permissions: '[]', active: 1, must_change_password: 0, created_at: new Date().toISOString(),
  }).execute()
  await audit(db, { userId: id, action: 'setup', object: 'user', objectId: id })
  await applyTemplate(db, { id }, input.template)
  return { token: await createSession(db, id, userAgent) }
}
