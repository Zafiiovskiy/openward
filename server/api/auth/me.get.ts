import { sessionInfo } from '../../services/auth'

/** Who is signed in, with their permissions, the ward's lock time and PIN length, and the language to show. */
export default definePublicApi({
  handler: ({ db, user }) => sessionInfo(db, user),
})
