import { z } from 'zod'
import { updateStayInput } from '#shared/schemas/patients'
import { updateStay } from '../../services/patients'

export default defineApi({
  can: 'patients.edit',
  params: z.object({ id: z.string() }),
  body: updateStayInput,
  handler: ({ db, user, params, body }) => updateStay(db, user, params.id, body),
})
