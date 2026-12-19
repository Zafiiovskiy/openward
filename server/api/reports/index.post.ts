import { saveReportInput } from '#shared/schemas/reports'
import { saveReport } from '../../services/reports'

export default defineApi({ can: 'reports.run', body: saveReportInput, handler: ({ db, user, body }) => saveReport(db, user, body) })
