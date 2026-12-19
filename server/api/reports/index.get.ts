import { listReports } from '../../services/reports'

/** Built-in and saved reports. */
export default defineApi({ can: 'reports.run', handler: ({ db }) => listReports(db) })
