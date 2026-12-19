import { z } from 'zod'
import { FIELD_OBJECTS } from '#shared/fields/types'
import { reorderFields } from '../../services/fields'

/** Change the order of one object's fields. */
export default defineApi({
  can: 'fields.manage',
  body: z.object({ object: z.enum(FIELD_OBJECTS), ids: z.array(z.string()).min(1) }),
  handler: async ({ db, user, body }) => {
    await reorderFields(db, user, body.object, body.ids)
    return { message: 'Порядок збережено' }
  },
})
