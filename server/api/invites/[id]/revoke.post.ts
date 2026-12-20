import { z } from 'zod'
import { revokeInvite } from '../../../services/accounts'

/** Cancel an invite link. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => revokeInvite(db, user, params.id),
})
