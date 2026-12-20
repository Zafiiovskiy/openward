import { setupInput } from '#shared/schemas/auth'
import { setupFirstAdmin } from '../services/setup'

/** Creates the first administrator on a fresh install; refused afterwards. */
export default definePublicApi({
  body: setupInput,
  handler: async ({ event, db, body }) => {
    const { token } = await setupFirstAdmin(db, body, userAgentOf(event))
    writeSessionToken(event, token)
    return { ok: true as const }
  },
})
