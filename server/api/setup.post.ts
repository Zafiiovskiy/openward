import { setupInput } from '#shared/schemas/auth'
import { setupFirstAdmin } from '../services/setup'

/** Creates the first administrator on a fresh install and signs them in (`token` for an app); refused afterwards. */
export default definePublicApi({
  body: setupInput,
  handler: async ({ event, db, body }) => {
    const { message, token } = await setupFirstAdmin(db, body, userAgentOf(event))
    return { message, ...(await grantTo(event, token)) }
  },
})
