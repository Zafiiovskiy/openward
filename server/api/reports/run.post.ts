import { runReportInput } from '#shared/schemas/reports'
import { runReport } from '../../services/reports'

/** Run a report for a period: rows, totals and a summary. */
export default defineApi({ can: 'reports.run', body: runReportInput, handler: ({ db, body }) => runReport(db, body) })
