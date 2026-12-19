import { z } from 'zod'
import { updateFieldInput } from '#shared/schemas/fields'
import { updateField } from '../../services/fields'

export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: updateFieldInput,
  handler: async ({ db, user, params, body }) => ({ field: await updateField(db, user, params.id, body), message: `Поле збережено: ${body.label}` }),
})
