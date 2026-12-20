import { z } from 'zod'
import { msg } from '../zod'
import { DEFAULT_PIN_LENGTH, PIN_LENGTHS } from './auth'

/**
 * How the shared station protects itself (Settings › Безпека): the screen locks after this
 * many minutes without use (0: never) and opens only with a PIN; new PINs have this many digits.
 */
export const securityInput = z.object({
  lockAfterMinutes: z.number().int(msg('admin.security.errors.wholeMinutes')).min(0, msg('admin.security.errors.min')).max(240, msg('admin.security.errors.max')),
  pinLength: z.union(PIN_LENGTHS.map((n) => z.literal(n)) as [z.ZodLiteral<4>, z.ZodLiteral<6>], msg('admin.security.errors.pinLength')),
})
export type Security = z.output<typeof securityInput>

/** Until the ward chooses in Settings › Безпека. */
export const DEFAULT_SECURITY: Security = { lockAfterMinutes: 10, pinLength: DEFAULT_PIN_LENGTH }
/** The lock times Settings › Безпека offers, in minutes (0: never); a value set through the API shows beside them. */
export const LOCK_MINUTES = [0, 5, 10, 15, 30] as const
