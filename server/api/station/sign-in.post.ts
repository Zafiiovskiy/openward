import { switchInput } from '#shared/schemas/auth'
import { endSession, switchUser } from '../../services/auth'
import { requireStation } from '../../services/stations'

/** Sign in at a station with a PIN, no password. Wrong PINs count towards the same lock as switching user. */
export default definePublicApi({
  body: switchInput,
  handler: async ({ event, db, body }) => {
    await requireStation(db, readStationToken(event))
    const { token, user } = await switchUser(db, body, userAgentOf(event))
    await endSession(db, readSessionToken(event))
    writeSessionToken(event, token)
    return { user }
  },
})
