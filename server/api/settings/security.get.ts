import { securityOverview } from '../../services/settings'

/** The lock time and PIN length, and how many people still have a PIN of the other length. */
export default defineApi({ can: 'settings.manage', handler: ({ db }) => securityOverview(db) })
