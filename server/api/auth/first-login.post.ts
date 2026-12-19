import type { UserId } from '#shared/ids'
import { firstLoginInput } from '#shared/schemas/auth'
import { completeFirstLogin } from '../../services/auth'

/** First sign-in with a temporary password: set a new password and a PIN. */
export default defineApi({
  body: firstLoginInput,
  handler: async ({ db, user, body }) => {
    await completeFirstLogin(db, user.id as UserId, body)
    return { ok: true as const }
  },
})
