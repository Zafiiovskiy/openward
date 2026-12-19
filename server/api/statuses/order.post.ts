import { orderInput } from '#shared/schemas/ward'
import { reorderStatuses } from '../../services/statuses'

/** Set the order of the stay statuses by their ids. */
export default defineApi({ can: 'fields.manage', body: orderInput, handler: ({ db, user, body }) => reorderStatuses(db, user, body.ids) })
