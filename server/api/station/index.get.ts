import { stationForToken } from '../../services/stations'

/** Is this device a station (its cookie or `X-OpenWard-Station`)? Its name if so; asked before anyone signs in. */
export default definePublicApi({
  handler: async ({ event, db }) => ({ station: await stationForToken(db, stationToken(event)) }),
})
