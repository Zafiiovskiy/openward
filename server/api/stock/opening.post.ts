import { openingInput } from '#shared/schemas/stock'
import { setOpeningStock } from '../../services/stock'

/** Record what is on the shelf when the ward starts, batch by batch; only for a drug with no history yet. */
export default defineApi({ can: 'drugs.manage', body: openingInput, handler: ({ db, user, body }) => setOpeningStock(db, user, body) })
