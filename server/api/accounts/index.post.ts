import { createAccountInput } from '#shared/schemas/auth'
import { createAccount } from '../../services/accounts'

export default defineApi({
  can: 'accounts.manage',
  body: createAccountInput,
  handler: ({ db, user, body }) => createAccount(db, user, body),
})
