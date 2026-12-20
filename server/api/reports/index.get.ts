import { reportsQuery } from '#shared/schemas/reports'
import { listReports } from '../../services/reports'

/** Built-in and saved reports (?archived=true: the archived ones, to restore). */
export default defineApi({ can: 'reports.run', query: reportsQuery, handler: ({ db, query }) => listReports(db, query) })
