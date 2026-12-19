import { orderInput } from '#shared/schemas/ward'
import { reorderRooms } from '../../services/ward'

/** Change the order of rooms. */
export default defineApi({ can: 'settings.manage', body: orderInput, handler: ({ db, user, body }) => reorderRooms(db, user, body.ids) })
