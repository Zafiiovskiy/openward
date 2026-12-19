import { listStaff } from '../../services/accounts'

/** The ward's people: names, logins, roles and whether they can sign in yet. No passwords or PINs. */
export default defineApi({ can: 'settings.manage', handler: ({ db }) => listStaff(db) })
