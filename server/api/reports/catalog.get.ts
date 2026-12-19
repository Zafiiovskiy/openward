import { reportCatalog } from '../../services/reports'

export default defineApi({ can: 'reports.run', handler: ({ db }) => reportCatalog(db) })
