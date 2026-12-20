import { switchInput } from '#shared/schemas/auth'
import { switchUser } from '../../services/auth'

/** Hand this signed-in device to another person, or unlock it: a PIN starts a new session (a cookie, or `token` for an app), the old one ends. */
export default defineApi({
  person: true,
  whileLocked: true,
  body: switchInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await switchUser(db, body, userAgentOf(event))
    return { user, ...(await beginSession(event, token)) }
  },
})
