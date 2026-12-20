import { registerStationInput } from '#shared/schemas/stations'
import { registerStation } from '../../services/stations'

/** Make the device that sends this a station: it opens to "Хто працює?" and people sign in with their PIN. An app gets the station's `token` (send it as `X-OpenWard-Station`). */
export default defineApi({
  person: true,
  can: 'settings.manage',
  body: registerStationInput,
  handler: async ({ event, db, user, body }) => {
    const { id, token, message } = await registerStation(db, user, body.name)
    return { id, message, ...grantStation(event, token) }
  },
})
