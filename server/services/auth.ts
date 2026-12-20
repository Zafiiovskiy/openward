import type { Insertable, Selectable } from 'kysely'
import { t } from '#shared/i18n'
import { newId, type UserId } from '#shared/ids'
import { isPermission, permissionsFor, type Permission } from '#shared/permissions'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
import type { CurrentUser, StationUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import type { UsersTable } from '../db/schema'
import { audit } from './audit'
import { getSecurity } from './settings'
import { applyTemplate } from './templates'
import { avatarsFor } from './profile'
import { AppError, tooManyAttempts, wrongPin } from './errors'
import { AttemptLimiter } from './limiter'
import { hashSecret, randomToken, sha256, verifySecret } from './secrets'
import { isStale } from '../utils/touch'

/** A shift is about 12 hours; a session ends after 12 hours without activity. */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000

const loginLimiter = new AttemptLimiter()
const pinLimiter = new AttemptLimiter()

type UserRow = Selectable<UsersTable>

/** A stored JSON list of permissions; anything unknown or unreadable is dropped. */
export function parsePermissions(json: string): Permission[] {
  try {
    const value: unknown = JSON.parse(json)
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
export async function insertUser(db: Db, user: NewUser): Promise<void> {
  await db.insertInto('users').values({
    password_hash: null, pin_hash: null, pin_length: null, extra_permissions: '[]', active: 1, must_change_password: 1, created_at: new Date().toISOString(),
    ...user,
  }).execute()
}

/** `pinLength` is the ward's setting: the length a person without a PIN will choose. */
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

/** True on a fresh install, before the first account: the app then shows first setup. */
export async function needsSetup(db: Db): Promise<boolean> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()
  return Number(row.n) === 0
}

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
 * @param now the clock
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
export async function lockSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.updateTable('sessions').set({ locked_at: new Date().toISOString() }).where('id', '=', sha256(token)).execute()
}

/**
 * New PINs have the length the ward chose.
 * @returns that length, to store with the PIN
 * @throws AppError 422 `pin_length` on the `pin` field
 */
async function checkPinLength(db: Db, pin: string) {
  const { pinLength } = await getSecurity(db)
  if (pin.length !== pinLength) throw new AppError(422, 'pin_length', t('app.errors.pinLength', { length: pinLength }), 'pin')
  return pinLength
}
export { checkPinLength }

/** Signs one browser out. */
export async function endSession(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.deleteFrom('sessions').where('id', '=', sha256(token)).execute()
}

/** Signs a person out everywhere (account turned off, password reset). */
export async function endAllSessions(db: Db, userId: UserId): Promise<void> {
  await db.deleteFrom('sessions').where('user_id', '=', userId).execute()
}

const wrongLogin = () => new AppError(401, 'invalid_credentials', t('app.errors.wrongLogin'))

/**
 * Signs in with login and password. Wrong passwords are counted per login (five in five minutes lock it for a while).
 * @returns `{ token, user }`: the session token, for the cookie
 * @throws AppError 401 `invalid_credentials`, the same for an unknown login, a wrong password and a disabled account; 429 `too_many_attempts`
 */
export async function login(db: Db, input: { login: string; password: string }, userAgent: string | null) {
  const wait = loginLimiter.retryAfter(input.login)
  if (wait) throw tooManyAttempts(wait)
  const user = await db.selectFrom('users').selectAll().where('login', '=', input.login).executeTakeFirst()
  if (!user || user.active !== 1 || !(await verifySecret(input.password, user.password_hash))) {
    loginLimiter.fail(input.login)
    throw wrongLogin()
  }
  loginLimiter.reset(input.login)
  await audit(db, { userId: user.id, action: 'login', object: 'user', objectId: user.id })
  return { token: await createSession(db, user.id, userAgent), user: toCurrentUser(user, (await getSecurity(db)).pinLength) }
}

/** People who can take over a shared station with their PIN. */
export async function stationUsers(db: Db): Promise<StationUser[]> {
  const rows = await db.selectFrom('users').select(['id', 'name', 'role', 'pin_length'])
    .where('active', '=', 1).where('pin_hash', 'is not', null).where('must_change_password', '=', 0)
    .orderBy('name').execute()
  const avatars = await avatarsFor(db, rows.map((r) => r.id))
  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, pinLength: r.pin_length ?? DEFAULT_PIN_LENGTH, avatar: avatars.get(r.id) ?? null }))
}

/**
 * Switch the shared nurse-station PC to another person by their PIN.
 * @returns `{ token, user }`: the new session's token; the caller ends the old one (`beginSession`)
 * @throws AppError 401 `invalid_pin` (also for an unknown or disabled person), 429 `too_many_attempts`
 */
export async function switchUser(db: Db, input: { userId: string; pin: string }, userAgent: string | null) {
  const user = await db.selectFrom('users').selectAll().where('id', '=', input.userId as UserId).executeTakeFirst()
  await requirePin(db, input.userId as UserId, input.pin, user?.active === 1)
  if (!user) throw wrongPin()
  await audit(db, { userId: user.id, action: 'switch_user', object: 'user', objectId: user.id })
  return { token: await createSession(db, user.id, userAgent), user: toCurrentUser(user, (await getSecurity(db)).pinLength) }
}

/**
 * Checks a person's PIN: switching the station to them, or signing a write-off, a correction,
 * a delivery or a count. Every wrong PIN counts against that person, wherever it was typed, so a
 * 4-digit PIN can't be guessed from an open session.
 * @param userId whose PIN it must be
 * @param pin the digits typed
 * @param allowed false refuses as a wrong PIN whatever was typed (a disabled account)
 * @throws AppError 429 `too_many_attempts` after five wrong PINs in five minutes, 401 `invalid_pin` on a wrong one
 */
export async function requirePin(db: Db, userId: UserId, pin: string | undefined, allowed = true): Promise<void> {
  const wait = pinLimiter.retryAfter(userId)
  if (wait) throw tooManyAttempts(wait)
  const user = await db.selectFrom('users').select('pin_hash').where('id', '=', userId).executeTakeFirst()
  if (!allowed || !pin || !(await verifySecret(pin, user?.pin_hash ?? null))) {
    pinLimiter.fail(userId)
    throw wrongPin()
  }
  pinLimiter.reset(userId)
}

/**
 * First sign-in with a temporary password: choose a real password and a PIN.
 * @throws AppError 422 `pin_length`
 */
export async function completeFirstLogin(db: Db, userId: UserId, input: { password: string; pin: string }) {
  const length = await checkPinLength(db, input.pin)
  await db.updateTable('users').set({
    pin_length: length,
    password_hash: await hashSecret(input.password),
    pin_hash: await hashSecret(input.pin),
    must_change_password: 0,
  }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'first_login', object: 'user', objectId: userId })
}

/**
 * A person sets a new PIN, of the ward's current length.
 * @throws AppError 422 `pin_length`
 */
export async function changePin(db: Db, userId: UserId, pin: string) {
  const length = await checkPinLength(db, pin)
  await db.updateTable('users').set({ pin_hash: await hashSecret(pin), pin_length: length }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'change_pin', object: 'user', objectId: userId })
}

/**
 * The very first account on a fresh install: an administrator, the ward and the chosen template's fields and statuses.
 * @returns `{ token }`: the administrator is signed in
 * @throws AppError 409 `already_set_up` once anyone exists
 */
export async function setupFirstAdmin(db: Db, input: { name: string; login: string; password: string; template: string }, userAgent: string | null) {
  if (!(await needsSetup(db))) throw new AppError(409, 'already_set_up', t('app.errors.alreadySetUp'))
  const id = newId('user')
  await insertUser(db, { id, name: input.name, login: input.login, role: 'admin', password_hash: await hashSecret(input.password), must_change_password: 0 })
  // The one ward this install runs; its name is set in Settings › Відділення (or by an agent).
  if (!(await db.selectFrom('wards').select('id').executeTakeFirst())) {
    await db.insertInto('wards').values({ id: newId('ward'), name: t('app.setup.wardName'), floor_plan: null, fields: '{}' }).execute()
  }
  await audit(db, { userId: id, action: 'setup', object: 'user', objectId: id })
  await applyTemplate(db, { id }, input.template)
  return { token: await createSession(db, id, userAgent) }
}
