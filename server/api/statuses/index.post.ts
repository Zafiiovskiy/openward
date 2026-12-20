import { statusInput } from '#shared/schemas/fields'
import { createStatus } from '../../services/statuses'

/** Add a stay status. */
export default defineApi({ can: 'fields.manage', body: statusInput, handler: ({ db, user, body }) => createStatus(db, user, body) })
