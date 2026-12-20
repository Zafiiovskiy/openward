import { createFieldInput } from '#shared/schemas/fields'
import { createField } from '../../services/fields'

/** Add a custom field to patients, stays or drugs. */
export default defineApi({ can: 'fields.manage', body: createFieldInput, handler: ({ db, user, body }) => createField(db, user, body) })
