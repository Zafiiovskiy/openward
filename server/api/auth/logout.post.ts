import { signOut } from '../../services/sessions'

/** Sign out of this browser or app: its session ends. */
export default definePublicApi({
  handler: async ({ event, db }) => {
    const reply = await signOut(db, sessionToken(event))
    clearSessionToken(event)
    return reply
  },
})
