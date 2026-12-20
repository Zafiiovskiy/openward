import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setReportArchived } from '../../../services/reports'

/** Take a saved report off the list ({ archived: true }) or bring it back (false). */
export default defineApi({ can: 'reports.run', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setReportArchived(db, user, params.id, body.archived) })
