import type { UserId } from '#shared/ids'
import { firstLoginInput } from '#shared/schemas/auth'
import { completeFirstLogin } from '../../services/auth'

/** First sign-in with a temporary password: set a new password and a PIN. */
export default defineApi({
  person: true,
  beforePasswordChange: true,
  body: firstLoginInput,
  handler: ({ db, user, body }) => completeFirstLogin(db, user.id as UserId, body),
})
