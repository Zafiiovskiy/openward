import { suggestLayout } from '../../services/ward'

/** A first layout (rooms along a corridor) for the current rooms and beds. Not saved. */
export default defineApi({ can: 'settings.manage', handler: ({ db }) => suggestLayout(db) })
