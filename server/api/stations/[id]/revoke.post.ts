import { z } from 'zod'
import { revokeStation, stationForToken } from '../../../services/stations'

/** Revoke a station: its computer signs in with a password again. */
export default defineApi({
  can: 'settings.manage',
  params: z.object({ id: z.string() }),
  handler: async ({ event, db, user, params }) => {
    const here = await stationForToken(db, readStationToken(event))
    const result = await revokeStation(db, user, params.id)
    if (here?.id === params.id) clearStationToken(event)
    return result
  },
})
