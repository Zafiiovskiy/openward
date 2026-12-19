import { z } from 'zod'
import { updateStatusInput } from '#shared/schemas/fields'
import { updateStatus } from '../../services/statuses'

export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: updateStatusInput,
  handler: async ({ db, user, params, body }) => ({ status: await updateStatus(db, user, params.id, body), message: `Статус збережено: ${body.label}` }),
})
