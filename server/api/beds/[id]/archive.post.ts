import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setBedArchived } from '../../../services/ward'

/** Remove a bed from the board and plan (or bring it back). Its history stays. */
export default defineApi({ can: 'settings.manage', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setBedArchived(db, user, params.id, body.archived) })
