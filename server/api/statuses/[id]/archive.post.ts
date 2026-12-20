import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setStatusArchived } from '../../../services/statuses'

/** Archive a stay status or bring it back. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setStatusArchived(db, user, params.id, body.archived) })
