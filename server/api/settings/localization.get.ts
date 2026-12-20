import { getLocalization } from '../../services/preferences'

/** The ward's default language: for everyone who hasn't chosen their own, and on the sign-in page. */
export default defineApi({ can: 'settings.manage', handler: ({ db }) => getLocalization(db) })
