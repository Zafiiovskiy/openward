import { switchInput } from '#shared/schemas/auth'
import { signInAtStation } from '../../services/auth'

/** Sign in at a station with a PIN, no password (a cookie, or `token` for an app). Wrong PINs count towards the same lock as switching user. */
export default definePublicApi({
  body: switchInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await signInAtStation(db, stationToken(event), body, userAgentOf(event))
    return { user, ...(await beginSession(event, token)) }
  },
})
