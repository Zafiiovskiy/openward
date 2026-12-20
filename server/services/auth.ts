import { t } from '#shared/i18n'
import type { UserId } from '#shared/ids'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, tooManyAttempts, wrongPin } from './errors'
import { AttemptLimiter } from './limiter'
import { checkPinLength, requirePin } from './pins'
import { hashSecret, verifySecret } from './secrets'
import { createSession } from './sessions'
import { getSecurity } from './settings'
import { toCurrentUser } from './users'

const loginLimiter = new AttemptLimiter()

const wrongLogin = () => new AppError(401, 'invalid_credentials', t('app.errors.wrongLogin'))

/**
 * Signs in with login and password. Wrong passwords are counted per login (five in five minutes lock it for a while).
 * @returns `{ token, user }`: the session token, for the cookie
 * @throws AppError 401 `invalid_credentials`, the same for an unknown login, a wrong password and a disabled account; 429 `too_many_attempts`
 */
export async function login(db: Db, input: { login: string; password: string }, userAgent: string | null, now = new Date()) {
  const wait = loginLimiter.retryAfter(input.login)
  if (wait) throw tooManyAttempts(wait)
  const user = await db.selectFrom('users').selectAll().where('login', '=', input.login).executeTakeFirst()
  if (!user || user.active !== 1 || !(await verifySecret(input.password, user.password_hash))) {
    loginLimiter.fail(input.login)
    throw wrongLogin()
  }
  loginLimiter.reset(input.login)
  await audit(db, { userId: user.id, action: 'login', object: 'user', objectId: user.id }, now)
  return { token: await createSession(db, user.id, userAgent, now), user: toCurrentUser(user, (await getSecurity(db)).pinLength) }
}

/**
 * Switch the shared nurse-station PC to another person by their PIN.
 * @returns `{ token, user }`: the new session's token; the caller ends the old one (`beginSession`)
 * @throws AppError 401 `invalid_pin` (also for an unknown or disabled person), 429 `too_many_attempts`
 */
export async function switchUser(db: Db, input: { userId: string; pin: string }, userAgent: string | null, now = new Date()) {
  const user = await db.selectFrom('users').selectAll().where('id', '=', input.userId as UserId).executeTakeFirst()
  await requirePin(db, input.userId as UserId, input.pin, user?.active === 1)
  if (!user) throw wrongPin()
  await audit(db, { userId: user.id, action: 'switch_user', object: 'user', objectId: user.id }, now)
  return { token: await createSession(db, user.id, userAgent, now), user: toCurrentUser(user, (await getSecurity(db)).pinLength) }
}

/**
 * First sign-in with a temporary password: choose a real password and a PIN.
 * @throws AppError 422 `pin_length`
 */
export async function completeFirstLogin(db: Db, userId: UserId, input: { password: string; pin: string }, now = new Date()): Promise<void> {
  const length = await checkPinLength(db, input.pin)
  await db.updateTable('users').set({
    pin_length: length,
    password_hash: await hashSecret(input.password),
    pin_hash: await hashSecret(input.pin),
    must_change_password: 0,
  }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'first_login', object: 'user', objectId: userId }, now)
}
