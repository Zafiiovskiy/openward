import { listReports } from '../../services/reports'

export default defineApi({ can: 'reports.run', handler: ({ db }) => listReports(db) })
