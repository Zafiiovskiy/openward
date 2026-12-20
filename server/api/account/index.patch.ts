import { profilePatch } from '#shared/schemas/account'
import { updateProfile } from '../../services/profile'

/** Change your own name (surname, first name, patronymic; send only what changes) as it shows on beds, signatures and the journal. */
export default defineApi({ person: true, body: profilePatch, handler: ({ db, user, body }) => updateProfile(db, user, body) })
