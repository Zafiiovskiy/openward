import { z } from 'zod'
import { deleteField } from '../../services/fields'

/** Permanent deletion: administrators only, archived fields only, the name typed when values exist. */
export default defineApi({
  can: 'config.delete',
  params: z.object({ id: z.string() }),
  body: z.object({ confirm: z.string().optional() }),
  handler: ({ db, user, params, body }) => deleteField(db, user, params.id, body.confirm),
})
