import { profileInput } from '#shared/schemas/account'
import { updateProfile } from '../../services/profile'

/** Change your own name (surname, first name, patronymic) as it shows on beds, signatures and the journal. */
export default defineApi({ person: true, body: profileInput, handler: ({ db, user, body }) => updateProfile(db, user, body) })
