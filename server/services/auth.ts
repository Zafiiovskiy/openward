import { t } from '#shared/i18n'
import type { UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, tooManyAttempts, wrongPin } from './errors'
import { AttemptLimiter } from './limiter'
import { checkPinLength, requirePin } from './pins'
import { localeInfo } from './preferences'
import { avatarsFor } from './profile'
import { hashSecret, verifySecret } from './secrets'
import { createSession } from './sessions'
import { getSecurity } from './settings'
import { needsSetup } from './setup'
import { requireStation } from './stations'
import { toCurrentUser } from './users'

/** Where a sign-in comes from: the browser's or app's user agent, and its address. */
export interface Origin { userAgent?: string | null; ip?: string | null }

/** Wrong passwords per login: five in five minutes lock that login for a while. */
const loginLimiter = new AttemptLimiter()
/**
 * Wrong passwords per address, whatever the login: one device on the Wi-Fi can't try every
 * nurse's login in turn. Generous, because a whole ward can share one address.
 */
const addressLimiter = new AttemptLimiter(20, 15 * 60_000)

const wrongLogin = () => new AppError(401, 'invalid_credentials', t('app.errors.wrongLogin'))

/**
 * Signs in with login and password. Wrong passwords are counted per login and per address.
 * @param from the user agent stored with the session, and the address wrong passwords are counted against
 * @returns `{ token, user }`: the session token, for the cookie or the app
 * @throws AppError 401 `invalid_credentials`, the same for an unknown login, a wrong password and a disabled account; 429 `too_many_attempts`
 */
export async function login(db: Db, input: { login: string; password: string }, from: Origin | null = null, now = new Date()) {
  const ip = from?.ip ?? null
  const wait = Math.max(loginLimiter.retryAfter(input.login), ip ? addressLimiter.retryAfter(ip) : 0)
  if (wait) throw tooManyAttempts(wait)
  const user = await db.selectFrom('users').selectAll().where('login', '=', input.login).executeTakeFirst()
  if (!user || user.active !== 1 || !(await verifySecret(input.password, user.password_hash))) {
    loginLimiter.fail(input.login)
    if (ip) addressLimiter.fail(ip)
    throw wrongLogin()
  }
  loginLimiter.reset(input.login)
  await audit(db, { userId: user.id, action: 'login', object: 'user', objectId: user.id }, now)
  return { token: await createSession(db, user.id, from?.userAgent ?? null, now), user: toCurrentUser(user, (await getSecurity(db)).pinLength) }
}

/**
 * Hands a signed-in device (the shared nurse-station PC, a ward tablet) to another person by their PIN, or unlocks it.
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
 * Signs in at a station with a PIN, no password. Wrong PINs count towards the same lock as switching.
 * @param stationToken the station's key (its cookie or `X-OpenWard-Station`)
 * @returns `{ token, user }`, as `switchUser`
 * @throws AppError 403 `not_station` without a valid station key, then as `switchUser`
 */
export async function signInAtStation(db: Db, stationToken: string | undefined, input: { userId: string; pin: string }, userAgent: string | null, now = new Date()) {
  await requireStation(db, stationToken, now)
  return switchUser(db, input, userAgent, now)
}

/**
 * Who is signed in, as the app starts: the person with their photo, whether the install still
 * needs its first setup, the ward's lock time and PIN length, and the language to show.
 * @param user the session's person, or null before sign-in
 */
export async function sessionInfo(db: Db, user: CurrentUser | null) {
  return {
    user: user && { ...user, avatar: (await avatarsFor(db, [user.id])).get(user.id) ?? null },
    needsSetup: user ? false : await needsSetup(db),
    security: await getSecurity(db),
    locale: await localeInfo(db, user?.id ?? null),
  }
}

/**
 * First sign-in with a temporary password: choose a real password and a PIN. Only while the
 * password is still the temporary one, so an open session can't be used to change someone's password.
 * @throws AppError 409 `no_temporary_password` once the password has been chosen, 422 `pin_length`
 */
export async function completeFirstLogin(db: Db, userId: UserId, input: { password: string; pin: string }, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('users').select('must_change_password').where('id', '=', userId).executeTakeFirst()
  if (row?.must_change_password !== 1) throw new AppError(409, 'no_temporary_password', t('app.errors.noTemporaryPassword'))
  const length = await checkPinLength(db, input.pin)
  await db.updateTable('users').set({
    pin_length: length,
    password_hash: await hashSecret(input.password),
    pin_hash: await hashSecret(input.pin),
    must_change_password: 0,
  }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'first_login', object: 'user', objectId: userId }, now)
  return { message: t('app.welcome.done') }
}
