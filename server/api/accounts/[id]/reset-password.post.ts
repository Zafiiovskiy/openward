import { z } from 'zod'
import { resetPassword } from '../../../services/accounts'

export default defineApi({
  can: 'accounts.manage',
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => resetPassword(db, user, params.id),
})
