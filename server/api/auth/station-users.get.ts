import { stationUsers } from '../../services/auth'

/** People who can switch to this shared computer with their PIN. */
export default defineApi({
  whileLocked: true,
  handler: ({ db }) => stationUsers(db),
})
