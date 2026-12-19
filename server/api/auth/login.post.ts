import { loginInput } from '#shared/schemas/auth'
import { login } from '../../services/auth'

/** Sign in with login and password; sets the session cookie. */
export default definePublicApi({
  body: loginInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await login(db, body, userAgentOf(event))
    writeSessionToken(event, token)
    return { user }
  },
})
