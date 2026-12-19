import { z } from 'zod'
import { fieldUsage } from '../../../services/fields'

/** How many records hold a value for a field, and what depends on it. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), handler: ({ db, params }) => fieldUsage(db, params.id) })
