import { drugInput } from '#shared/schemas/stock'
import { createDrug } from '../../services/stock'

/** Add a drug. */
export default defineApi({ can: 'drugs.manage', body: drugInput, handler: ({ db, user, body }) => createDrug(db, user, body) })
