import { endSession } from '../../services/auth'

export default definePublicApi({
  handler: async ({ event, db }) => {
    await endSession(db, readSessionToken(event))
    clearSessionToken(event)
    return { ok: true as const }
  },
})
