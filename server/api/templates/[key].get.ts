import { z } from 'zod'
import { templateDetail } from '../../services/templates'

/** One clinic template in full: every field (type, options, required, conditions) and status it brings. */
export default defineApi({ params: z.object({ key: z.string().min(1) }), handler: ({ params }) => templateDetail(params.key) })
