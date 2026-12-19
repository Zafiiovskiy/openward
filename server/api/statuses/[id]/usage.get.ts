import { z } from 'zod'
import { statusUsage } from '../../../services/statuses'

/** How many stays had a status, how many have it now, and which statuses lead to it. */
export default defineApi({ can: 'fields.manage', params: z.object({ id: z.string() }), handler: ({ db, params }) => statusUsage(db, params.id) })
