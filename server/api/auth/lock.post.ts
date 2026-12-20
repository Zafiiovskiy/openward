import { lockSession } from '../../services/sessions'

/** Lock the shared station now; a PIN opens it again. */
export default defineApi({
  whileLocked: true,
  handler: async ({ event, db }) => {
    await lockSession(db, readSessionToken(event))
    return { ok: true as const }
  },
})
