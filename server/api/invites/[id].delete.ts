import { z } from 'zod'
import { revokeInvite } from '../../services/accounts'

export default defineApi({
  can: 'accounts.manage',
  params: z.object({ id: z.string() }),
  handler: async ({ db, user, params }) => {
    await revokeInvite(db, user, params.id)
    return { ok: true as const }
  },
})
