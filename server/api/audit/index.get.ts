import { auditQuery } from '#shared/schemas/audit'
import { listAudit } from '../../services/audit'

/** One day of the Журнал дій: who did what and when, in words, newest first; filter by person or kind. */
export default defineApi({
  can: 'settings.manage',
  query: auditQuery,
  handler: ({ db, user, query }) => listAudit(db, user, query),
})
