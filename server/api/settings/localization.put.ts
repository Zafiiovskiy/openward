import { localizationInput } from '#shared/schemas/preferences'
import { setLocalization } from '../../services/preferences'

/** Set the ward's default language (`uk` or `en`). People who chose their own keep it. */
export default defineApi({ can: 'settings.manage', body: localizationInput, handler: ({ db, user, body }) => setLocalization(db, user, body) })
