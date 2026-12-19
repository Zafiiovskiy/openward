import { createAccountInput } from '#shared/schemas/auth'
import { createAccount } from '../../services/accounts'

/** Create an account with a temporary password. */
export default defineApi({
  person: true,
  can: 'accounts.manage',
  body: createAccountInput,
  handler: ({ db, user, body }) => createAccount(db, user, body),
})
