import { registerStationInput } from '#shared/schemas/stations'
import { registerStation } from '../../services/stations'

/** Make the browser that sends this a station: it opens to "Хто працює?" and people sign in with their PIN. */
export default defineApi({
  person: true,
  can: 'settings.manage',
  body: registerStationInput,
  handler: async ({ event, db, user, body }) => {
    const { id, token, message } = await registerStation(db, user, body.name)
    writeStationToken(event, token)
    return { id, message }
  },
})
