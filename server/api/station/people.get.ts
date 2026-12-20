import { stationPeople } from '../../services/stations'

/** The people who can sign in or switch with a PIN (names, roles, PIN lengths): at a station before sign-in, or for anyone signed in (also while locked). */
export default definePublicApi({
  handler: ({ event, db, user }) => stationPeople(db, { user, stationToken: stationToken(event) }),
})
