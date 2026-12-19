import { z } from 'zod'
import { changeStatusInput } from '#shared/schemas/patients'
import { changeStatus } from '../../../services/patients'

/** Move a stay to a next status; one that ends the stay discharges the patient. */
export default defineApi({
  can: 'patients.move',
  params: z.object({ id: z.string() }),
  body: changeStatusInput,
  handler: ({ db, user, params, body }) => changeStatus(db, user, params.id, body.status, new Date(), body.at),
})
