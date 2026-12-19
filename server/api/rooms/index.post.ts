import { createRoomInput } from '#shared/schemas/ward'
import { createRoom } from '../../services/ward'

/** Add a room with its beds. */
export default defineApi({ can: 'settings.manage', body: createRoomInput, handler: ({ db, user, body }) => createRoom(db, user, body) })
