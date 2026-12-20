import { stationUsers } from '../../services/users'
import { requireStation } from '../../services/stations'

/** At a station, before anyone signs in: the people who can sign in with a PIN (names and roles only). */
export default definePublicApi({
  handler: async ({ event, db }) => {
    await requireStation(db, readStationToken(event))
    return stationUsers(db)
  },
})
