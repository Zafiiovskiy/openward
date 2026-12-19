import { z } from 'zod'
import { resetPassword } from '../../../services/accounts'

/** Give a person a temporary password; they choose a new one at next sign-in. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => resetPassword(db, user, params.id),
})
