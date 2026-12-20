import { z } from 'zod'
import { revokeStation } from '../../../services/stations'

/** Revoke a station: its computer signs in with a password again. */
export default defineApi({
  can: 'settings.manage',
  params: z.object({ id: z.string() }),
  handler: async ({ event, db, user, params }) => {
    const reply = await revokeStation(db, user, params.id, stationToken(event))
    if (reply.current) clearStationToken(event)
    return reply
  },
})
