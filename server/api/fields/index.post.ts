import { createFieldInput } from '#shared/schemas/fields'
import { createField } from '../../services/fields'

export default defineApi({
  can: 'fields.manage',
  body: createFieldInput,
  handler: async ({ db, user, body }) => ({ field: await createField(db, user, body), message: `Поле додано: ${body.label}` }),
})
