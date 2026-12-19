import { stationUsers } from '../../services/auth'

export default defineApi({
  handler: ({ db }) => stationUsers(db),
})
