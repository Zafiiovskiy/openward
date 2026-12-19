import { drugInput } from '#shared/schemas/stock'
import { createDrug } from '../../services/stock'

export default defineApi({ can: 'drugs.manage', body: drugInput, handler: ({ db, user, body }) => createDrug(db, user, body) })
