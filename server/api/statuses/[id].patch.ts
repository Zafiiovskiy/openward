import { z } from 'zod'
import { statusPatch } from '#shared/schemas/fields'
import { updateStatus } from '../../services/statuses'

/** Change a stay status (words, colour, bed look, next steps): send only what changes. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), body: statusPatch, handler: ({ db, user, params, body }) => updateStatus(db, user, params.id, body) })
