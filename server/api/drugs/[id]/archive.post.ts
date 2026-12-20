import { z } from 'zod'
import { archiveInput } from '#shared/schemas/ward'
import { setDrugArchived } from '../../../services/stock'

/** Take a drug off the list (archived: true) or bring it back. Refused while any is on the shelf. */
export default defineApi({ can: 'drugs.manage', params: z.object({ id: z.string() }), body: archiveInput, handler: ({ db, user, params, body }) => setDrugArchived(db, user, params.id, body.archived) })
