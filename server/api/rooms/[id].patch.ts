import { z } from 'zod'
import { roomPatch } from '#shared/schemas/ward'
import { updateRoom } from '../../services/ward'

/** Rename a room or change its kind: send only what changes. */
export default defineApi({ can: 'settings.manage', params: z.object({ id: z.string() }), body: roomPatch, handler: ({ db, user, params, body }) => updateRoom(db, user, params.id, body) })
