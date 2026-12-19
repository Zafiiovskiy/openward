import { listAccounts } from '../../services/accounts'

/** Everyone with an account: role, permissions, whether they have a PIN. */
export default defineApi({
  person: true,
  can: 'accounts.manage', handler: ({ db }) => listAccounts(db) })
