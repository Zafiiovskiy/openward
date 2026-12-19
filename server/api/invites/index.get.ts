import { listInvites } from '../../services/accounts'

export default defineApi({ can: 'accounts.manage', handler: ({ db }) => listInvites(db) })
