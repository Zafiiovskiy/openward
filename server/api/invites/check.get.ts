import { z } from 'zod'
import { describeInvite } from '../../services/accounts'

/** What an invite link is for, before someone fills it in. */
export default definePublicApi({
  query: z.object({ token: z.string() }),
  handler: ({ db, query }) => describeInvite(db, query.token),
})
