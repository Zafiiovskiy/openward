import { listStations, stationForToken } from '../../services/stations'

/** The ward's station computers: name, who added it, when it was last used, revoked or not. */
export default defineApi({
  can: 'settings.manage',
  handler: async ({ event, db }) => listStations(db, (await stationForToken(db, readStationToken(event)))?.id ?? null),
})
