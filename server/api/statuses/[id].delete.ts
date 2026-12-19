import { z } from 'zod'
import { deleteStatus } from '../../services/statuses'

/** Permanent deletion: administrators only, archived statuses that no stay ever had. */
export default defineApi({
  can: 'config.delete',
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => deleteStatus(db, user, params.id),
})
