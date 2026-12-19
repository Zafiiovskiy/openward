import { z } from 'zod'
import { archiveReport } from '../../../services/reports'

export default defineApi({ can: 'reports.run', params: z.object({ id: z.string() }), handler: ({ db, user, params }) => archiveReport(db, user, params.id) })
