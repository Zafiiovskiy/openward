import { admitInput } from '#shared/schemas/patients'
import { admit } from '../../services/patients'

export default defineApi({
  can: 'patients.move',
  body: admitInput,
  handler: ({ db, user, body }) => admit(db, user, body),
})
