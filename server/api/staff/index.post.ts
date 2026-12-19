import { addStaffInput } from '#shared/schemas/auth'
import { addStaff } from '../../services/accounts'

/** Add nurses, head nurses and doctors in bulk, without passwords: an administrator gives each one a temporary password. */
export default defineApi({ can: 'settings.manage', body: addStaffInput, handler: ({ db, user, body }) => addStaff(db, user, body) })
