import { z } from 'zod'
import { updateAccountInput } from '#shared/schemas/auth'
import { updateAccount } from '../../services/accounts'

/** Change a person's role, extra permissions, or turn the account off or on. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  params: z.object({ id: z.string() }),
  body: updateAccountInput,
  handler: async ({ db, user, params, body }) => {
    await updateAccount(db, user, params.id, body)
    return { ok: true as const }
  },
})
