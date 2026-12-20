import { fieldOrderInput } from '#shared/schemas/fields'
import { reorderFields } from '../../services/fields'

/** Change the order of one object's fields. */
export default defineApi({ can: 'fields.manage', body: fieldOrderInput, handler: ({ db, user, body }) => reorderFields(db, user, body.object, body.ids) })
