import { statusInput } from '#shared/schemas/fields'
import { createStatus } from '../../services/statuses'

/** Add a stay status. */
export default defineApi({
  can: 'fields.manage',
  body: statusInput,
  handler: async ({ db, user, body }) => ({ status: await createStatus(db, user, body), message: `Статус додано: ${body.label}` }),
})
