import { z } from 'zod'
import { getPatient } from '../../services/patients'

/** One patient: details, fields, current or last stay, its history, doses and changes. */
export default defineApi({
  can: 'patients.view',
  params: z.object({ id: z.string() }),
  handler: ({ db, params }) => getPatient(db, params.id),
})
