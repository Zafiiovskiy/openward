import { z } from 'zod'
import { describeInvite } from '../../services/accounts'

export default definePublicApi({
  query: z.object({ token: z.string() }),
  handler: ({ db, query }) => describeInvite(db, query.token),
})
