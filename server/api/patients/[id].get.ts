import { z } from 'zod'
import { getPatient } from '../../services/patients'

export default defineApi({
  can: 'patients.view',
  params: z.object({ id: z.string() }),
  handler: ({ db, params }) => getPatient(db, params.id),
})
