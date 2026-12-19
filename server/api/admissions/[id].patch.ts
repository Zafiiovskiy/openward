import { z } from 'zod'
import { stayInput } from '#shared/schemas/patients'
import { updateStay } from '../../services/patients'

export default defineApi({
  can: 'patients.move',
  params: z.object({ id: z.string() }),
  body: stayInput,
  handler: ({ db, user, params, body }) => updateStay(db, user, params.id, body),
})
