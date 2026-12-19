import { z } from 'zod'
import { correctInput } from '#shared/schemas/stock'
import { correctAdministration } from '../../../services/administrations'

export default defineApi({
  can: 'administrations.write',
  params: z.object({ id: z.string() }),
  body: correctInput,
  handler: ({ db, user, params, body }) => correctAdministration(db, user, params.id, body),
})
