import { admitInput } from '#shared/schemas/patients'
import { admit } from '../../services/patients'

/** Admit a patient to a free bed. A known history number re-admits that patient. */
export default defineApi({
  can: 'patients.move',
  body: admitInput,
  handler: ({ db, user, body }) => admit(db, user, body),
})
