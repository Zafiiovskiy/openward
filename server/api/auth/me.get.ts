import { needsSetup } from '../../services/auth'

export default definePublicApi({
  handler: async ({ db, user }) => ({ user, needsSetup: user ? false : await needsSetup(db) }),
})
