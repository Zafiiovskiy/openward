import { z } from 'zod'
import { addBedsInput } from '#shared/schemas/ward'
import { addBeds } from '../../../services/ward'

/** Add beds to a room, numbered after the last one. */
export default defineApi({ can: 'settings.manage', params: z.object({ id: z.string() }), body: addBedsInput, handler: ({ db, user, params, body }) => addBeds(db, user, params.id, body.count) })
