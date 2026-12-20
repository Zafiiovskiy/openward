import { listStations } from '../../services/stations'

/** The ward's station computers: name, who added it, when it was last used, revoked or not, and which one this is. */
export default defineApi({
  can: 'settings.manage',
  handler: ({ event, db }) => listStations(db, stationToken(event)),
})
