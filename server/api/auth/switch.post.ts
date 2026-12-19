import { switchInput } from '#shared/schemas/auth'
import { endSession, switchUser } from '../../services/auth'

/** Hand the shared station to another person: their PIN starts a new session, the old one ends. */
export default defineApi({
  body: switchInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await switchUser(db, body, userAgentOf(event))
    await endSession(db, readSessionToken(event))
    writeSessionToken(event, token)
    return { user }
  },
})
