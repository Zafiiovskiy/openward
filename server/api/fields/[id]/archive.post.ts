import { z } from 'zod'
import { setFieldArchived } from '../../../services/fields'

/** Archive a field (values are kept) or bring it back. */
export default defineApi({
  can: 'fields.manage',
  params: z.object({ id: z.string() }),
  body: z.object({ archived: z.boolean() }),
  handler: async ({ db, user, params, body }) => {
    await setFieldArchived(db, user, params.id, body.archived)
    return { message: body.archived ? 'Поле архівовано' : 'Поле повернуто' }
  },
})
