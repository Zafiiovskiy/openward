import { stationForToken } from '../../services/stations'

/** Is this browser a station? Its name if so; asked before anyone signs in. */
export default definePublicApi({
  handler: async ({ event, db }) => ({ station: await stationForToken(db, readStationToken(event)) }),
})
