import { preferencesInput } from '#shared/schemas/preferences'
import { setPreferences } from '../../services/preferences'

/** Choose your own interface language (`uk` or `en`), or `null` to follow the ward's default. */
export default defineApi({ body: preferencesInput, handler: ({ db, user, body }) => setPreferences(db, user, body) })
