import { acceptInviteInput } from '#shared/schemas/auth'
import { acceptInvite } from '../../services/accounts'

/** Create an account from an invite link. */
export default definePublicApi({
  body: acceptInviteInput,
  handler: async ({ event, db, body }) => {
    const { token } = await acceptInvite(db, body, userAgentOf(event))
    writeSessionToken(event, token)
    return { ok: true as const }
  },
})
