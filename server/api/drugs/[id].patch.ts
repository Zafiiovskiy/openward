import { z } from 'zod'
import { drugInput } from '#shared/schemas/stock'
import { updateDrug } from '../../services/stock'

export default defineApi({
  can: 'drugs.manage',
  params: z.object({ id: z.string() }),
  body: drugInput,
  handler: ({ db, user, params, body }) => updateDrug(db, user, params.id, body),
})
