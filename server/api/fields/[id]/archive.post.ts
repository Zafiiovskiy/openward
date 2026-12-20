import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setFieldArchived } from '../../../services/fields'

/** Archive a field (values are kept) or bring it back. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setFieldArchived(db, user, params.id, body.archived) })
