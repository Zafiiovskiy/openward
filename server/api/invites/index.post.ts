import { createInviteInput } from '#shared/schemas/auth'
import { createInvite } from '../../services/accounts'

/** Make an invite link for a role. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  body: createInviteInput,
  handler: async ({ event, db, user, body }) => {
    const { id, token } = await createInvite(db, user, body)
    return { id, url: `${getRequestURL(event).origin}/invite/${token}` }
  },
})
