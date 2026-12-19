import { z } from 'zod'
import { fieldUsage } from '../../../services/fields'

export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), handler: ({ db, params }) => fieldUsage(db, params.id) })
