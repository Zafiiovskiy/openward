import { z } from 'zod'
import { updatePatientInput } from '#shared/schemas/patients'
import { updatePatient } from '../../services/patients'

/** Save some of a patient's details and fields. */
export default defineApi({
  can: 'patients.edit',
  params: z.object({ id: z.string() }),
  body: updatePatientInput,
  handler: ({ db, user, params, body }) => updatePatient(db, user, params.id, body),
})
