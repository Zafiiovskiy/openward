import { listStaff } from '../../services/accounts'

/** The ward's people (needs settings.manage or accounts.manage): names, logins, roles, whether they can sign in yet; with accounts.manage in the app also extra permissions, a password waiting to be changed and the last time seen. No passwords or PINs. */
export default defineApi({ handler: ({ db, user }) => listStaff(db, user) })
