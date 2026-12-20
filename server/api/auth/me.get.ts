import { needsSetup } from '../../services/setup'
import { localeInfo } from '../../services/preferences'
import { avatarsFor } from '../../services/profile'
import { getSecurity } from '../../services/settings'

/** Who is signed in, with their permissions, the ward's lock time and PIN length, and the language to show. */
export default definePublicApi({
  handler: async ({ db, user }) => ({
    user: user && { ...user, avatar: (await avatarsFor(db, [user.id])).get(user.id) ?? null },
    needsSetup: user ? false : await needsSetup(db),
    security: await getSecurity(db),
    locale: await localeInfo(db, user?.id ?? null),
  }),
})
