import type { UserId } from '#shared/ids'
import { listDevices } from '../../../services/sessions'

/** Where you are signed in: your open sessions in browsers and apps, the most recent first, this one marked `current`. */
export default defineApi({
  person: true,
  handler: ({ event, db, user }) => listDevices(db, user.id as UserId, sessionToken(event)),
})
