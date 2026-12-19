import { z } from 'zod'
import { bedUseInput } from '#shared/schemas/ward'
import { setBedInUse } from '../../services/ward'

/** Close a bed for a while or open it again: a day-to-day step for whoever moves patients. */
export default defineApi({ can: 'patients.move', params: z.object({ id: z.string() }), body: bedUseInput, handler: ({ db, user, params, body }) => setBedInUse(db, user, params.id, body.inUse, body.reason) })
