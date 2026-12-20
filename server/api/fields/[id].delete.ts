import { z } from 'zod'
import { deleteQuery } from '#shared/schemas/fields'
import { deleteField } from '../../services/fields'

/** Permanent deletion: administrators only, archived fields only, the name typed (`?confirm=`) when values exist. */
export default defineApi({
  can: 'config.delete',
  params: z.object({ id: z.string() }),
  query: deleteQuery,
  handler: ({ db, user, params, query }) => deleteField(db, user, params.id, query),
})
