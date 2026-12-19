import { securityInput } from '#shared/schemas/settings'
import { setSecurity } from '../../services/settings'

/** Set how long the station may stay idle before it locks (0: never) and how many digits new PINs have. */
export default defineApi({ can: 'settings.manage', body: securityInput, handler: ({ db, user, body }) => setSecurity(db, user, body) })
