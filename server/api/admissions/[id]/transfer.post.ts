import { z } from 'zod'
import { transferInput } from '#shared/schemas/patients'
import { transfer } from '../../../services/patients'

/** Move a stay to another free bed. */
export default defineApi({
  can: 'patients.move',
  params: z.object({ id: z.string() }),
  body: transferInput,
  handler: ({ db, user, params, body }) => transfer(db, user, params.id, body.bedId, new Date(), { swap: body.swap }),
})
