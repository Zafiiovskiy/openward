import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setRoomArchived } from '../../../services/ward'

/** Remove a room and its beds from the board and plan (or bring them back). History stays. */
export default defineApi({ can: 'settings.manage', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setRoomArchived(db, user, params.id, body.archived) })
