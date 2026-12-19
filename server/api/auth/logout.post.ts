import { endSession } from '../../services/auth'

/** Sign out of this browser. */
export default definePublicApi({
  handler: async ({ event, db }) => {
    await endSession(db, readSessionToken(event))
    clearSessionToken(event)
    return { ok: true as const }
  },
})
