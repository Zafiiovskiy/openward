import { wardInput } from '#shared/schemas/ward'
import { renameWard } from '../../services/ward'

/** Rename the ward. */
export default defineApi({ can: 'settings.manage', body: wardInput, handler: ({ db, user, body }) => renameWard(db, user, body.name) })
