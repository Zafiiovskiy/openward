import { addStaffInput } from '#shared/schemas/auth'
import { addStaff } from '../../services/accounts'

/** Add people, one or many (needs settings.manage or accounts.manage). With accounts.manage in the app each gets a temporary password, shown once, and administrators may be added; otherwise, and always through a key, people come without passwords. Names already on staff are skipped. */
export default defineApi({ body: addStaffInput, handler: ({ db, user, body }) => addStaff(db, user, body) })
