import { switchInput } from '#shared/schemas/auth'
import { switchUser } from '../../services/auth'

/** Hand the shared station to another person, or unlock it: a PIN starts a new session, the old one ends. */
export default defineApi({
  whileLocked: true,
  body: switchInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await switchUser(db, body, userAgentOf(event))
    await beginSession(event, token)
    return { user }
  },
})
