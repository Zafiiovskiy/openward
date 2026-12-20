import { t } from '#shared/i18n'
import type { UserId } from '#shared/ids'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, tooManyAttempts, wrongPin } from './errors'
import { AttemptLimiter } from './limiter'
import { hashSecret, verifySecret } from './secrets'
import { getSecurity } from './settings'

const pinLimiter = new AttemptLimiter()

/**
 * New PINs have the length the ward chose.
 * @returns that length, to store with the PIN
 * @throws AppError 422 `pin_length` on the `pin` field
 */
export async function checkPinLength(db: Db, pin: string): Promise<number> {
  const { pinLength } = await getSecurity(db)
  if (pin.length !== pinLength) throw new AppError(422, 'pin_length', t('app.errors.pinLength', { length: pinLength }), 'pin')
  return pinLength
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
 * A person sets a new PIN, of the ward's current length.
 * @throws AppError 422 `pin_length`
 */
export async function changePin(db: Db, userId: UserId, pin: string, now = new Date()): Promise<void> {
  const length = await checkPinLength(db, pin)
  await db.updateTable('users').set({ pin_hash: await hashSecret(pin), pin_length: length }).where('id', '=', userId).execute()
  await audit(db, { userId, action: 'change_pin', object: 'user', objectId: userId }, now)
}
