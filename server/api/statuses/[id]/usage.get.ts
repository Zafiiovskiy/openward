import { z } from 'zod'
import { statusUsage } from '../../../services/statuses'

export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), handler: ({ db, params }) => statusUsage(db, params.id) })
