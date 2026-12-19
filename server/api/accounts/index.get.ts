import { listAccounts } from '../../services/accounts'

export default defineApi({ can: 'accounts.manage', handler: ({ db }) => listAccounts(db) })
