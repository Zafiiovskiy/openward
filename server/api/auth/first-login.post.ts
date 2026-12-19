import type { UserId } from '#shared/ids'
import { firstLoginInput } from '#shared/schemas/auth'
import { completeFirstLogin } from '../../services/auth'

export default defineApi({
  body: firstLoginInput,
  handler: async ({ db, user, body }) => {
    await completeFirstLogin(db, user.id as UserId, body)
    return { ok: true as const }
  },
})
