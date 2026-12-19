import { z } from 'zod'
import { saveReportInput } from '#shared/schemas/reports'
import { saveReport } from '../../services/reports'

/** Change a saved report. */
export default defineApi({
  can: 'reports.run',
  params: z.object({ id: z.string() }),
  body: saveReportInput,
  handler: ({ db, user, params, body }) => saveReport(db, user, body, params.id),
})
