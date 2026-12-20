import { z } from 'zod'
import { updateStatusInput } from '#shared/schemas/fields'
import { updateStatus } from '../../services/statuses'
import { t } from '#shared/i18n'

/** Change a stay status: words, colour, bed look, next steps. */
export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: updateStatusInput,
  handler: async ({ db, user, params, body }) => ({ status: await updateStatus(db, user, params.id, body), message: t('fields.statuses.messages.saved', { label: body.label }) }),
})
