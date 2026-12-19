import { needsSetup } from '../../services/auth'

/** Who is signed in, with their permissions. */
export default definePublicApi({
  handler: async ({ db, user }) => ({ user, needsSetup: user ? false : await needsSetup(db) }),
})
