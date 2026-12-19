import { reportCatalog } from '../../services/reports'

/** What reports can show: each source with its columns, including the clinic's fields. */
export default defineApi({ can: 'reports.run', handler: ({ db }) => reportCatalog(db) })
