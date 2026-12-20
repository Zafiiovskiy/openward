import { z } from 'zod'
import { setStatusArchived } from '../../../services/statuses'
import { t } from '#shared/i18n'

/** Archive a stay status or bring it back. */
export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: z.object({ archived: z.boolean() }),
  handler: async ({ db, user, params, body }) => {
    await setStatusArchived(db, user, params.id, body.archived)
    return { message: t(body.archived ? 'fields.statuses.messages.archived' : 'fields.statuses.messages.restored') }
  },
})
