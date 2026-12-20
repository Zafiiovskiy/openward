import { lockSession } from '../../services/sessions'

/** Lock this session now (the shared station left idle); a PIN opens it again (`POST /api/auth/switch`). */
export default defineApi({
  whileLocked: true,
  handler: ({ event, db }) => lockSession(db, sessionToken(event)),
})
