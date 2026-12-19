import type { UserId } from '#shared/ids'
import { changePinInput } from '#shared/schemas/auth'
import { changePin } from '../../services/auth'

export default defineApi({
  body: changePinInput,
  handler: async ({ db, user, body }) => {
    await changePin(db, user.id as UserId, body.pin)
    return { ok: true as const }
  },
})
