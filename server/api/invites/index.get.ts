import { listInvites } from '../../services/accounts'

/** Invite links that are still open. */
export default defineApi({
  person: true,
  can: 'accounts.manage', handler: ({ db }) => listInvites(db) })
