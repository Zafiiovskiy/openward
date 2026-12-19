import { z } from 'zod'
import { updateRoomInput } from '#shared/schemas/ward'
import { updateRoom } from '../../services/ward'

/** Rename a room or change its kind. */
export default defineApi({ can: 'settings.manage', params: z.object({ id: z.string() }), body: updateRoomInput, handler: ({ db, user, params, body }) => updateRoom(db, user, params.id, body) })
