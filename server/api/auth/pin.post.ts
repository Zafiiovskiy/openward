import type { UserId } from '#shared/ids'
import { changePinInput } from '#shared/schemas/auth'
import { changePin } from '../../services/pins'

/** Set one's first PIN, or change it: `currentPin` is required once there is one (wrong ones count like any PIN). */
export default defineApi({
  person: true,
  body: changePinInput,
  handler: ({ db, user, body }) => changePin(db, user.id as UserId, body),
})
