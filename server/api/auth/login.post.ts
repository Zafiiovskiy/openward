import { loginInput } from '#shared/schemas/auth'
import { login } from '../../services/auth'

/** Sign in with login and password: a session cookie, or with `X-OpenWard-Client: app` the session's `token` and `expiresAt` in the reply. */
export default definePublicApi({
  body: loginInput,
  handler: async ({ event, db, body }) => {
    const { token, user } = await login(db, body, { userAgent: userAgentOf(event), ip: ipOf(event) })
    return { user, ...(await grantTo(event, token)) }
  },
})
