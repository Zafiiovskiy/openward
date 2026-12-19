import { needsSetup } from '../../services/auth'
import { getSecurity } from '../../services/settings'

/** Who is signed in, with their permissions, and the ward's lock time and PIN length. */
export default definePublicApi({
  handler: async ({ db, user }) => ({ user, needsSetup: user ? false : await needsSetup(db), security: await getSecurity(db) }),
})
