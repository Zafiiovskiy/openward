import { createInviteInput } from '#shared/schemas/auth'
import { createInvite } from '../../services/accounts'

/** Make an invite link for a role; the link is in the reply once and never again. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  body: createInviteInput,
  handler: ({ event, db, user, body }) => createInvite(db, user, body, getRequestURL(event, { xForwardedProto: true }).origin),
})
