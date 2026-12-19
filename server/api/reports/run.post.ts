import { runReportInput } from '#shared/schemas/reports'
import { runReport } from '../../services/reports'

export default defineApi({ can: 'reports.run', body: runReportInput, handler: ({ db, body }) => runReport(db, body) })
