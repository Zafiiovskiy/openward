import { z } from 'zod'
import { reportPatch } from '#shared/schemas/reports'
import { updateReport } from '../../services/reports'

/** Change a saved report: send only what changes (its name, or parts of its definition). Built-in reports don't change. */
export default defineApi({ can: 'reports.run', params: z.object({ id: z.string() }), body: reportPatch, handler: ({ db, user, params, body }) => updateReport(db, user, params.id, body) })
