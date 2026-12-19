import { z } from 'zod'
import { patientFields } from '#shared/schemas/patients'
import { updatePatient } from '../../services/patients'

export default defineApi({
  can: 'patients.edit',
  params: z.object({ id: z.string() }),
  body: patientFields,
  handler: ({ db, user, params, body }) => updatePatient(db, user, params.id, body),
})
