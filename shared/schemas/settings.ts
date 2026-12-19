import { z } from 'zod'
import { PIN_LENGTHS } from './auth'

/**
 * How the shared station protects itself (Settings › Безпека): the screen locks after this
 * many minutes without use (0: never) and opens only with a PIN; new PINs have this many digits.
 */
export const securityInput = z.object({
  lockAfterMinutes: z.number().int('Цілі хвилини').min(0, 'Не менше 0').max(240, 'Не більше 240 хвилин'),
  pinLength: z.union(PIN_LENGTHS.map((n) => z.literal(n)) as [z.ZodLiteral<4>, z.ZodLiteral<6>], { message: 'PIN має 4 або 6 цифр' }),
})
export type Security = z.output<typeof securityInput>

export const DEFAULT_SECURITY: Security = { lockAfterMinutes: 10, pinLength: 4 }
