import { statusInput } from '#shared/schemas/fields'
import { createStatus } from '../../services/statuses'
import { t } from '#shared/i18n'

/** Add a stay status. */
export default defineApi({
  can: 'fields.manage',
  body: statusInput,
  handler: async ({ db, user, body }) => ({ status: await createStatus(db, user, body), message: t('fields.statuses.messages.added', { label: body.label }) }),
})
