import { recountInput } from '#shared/schemas/stock'
import { recount } from '../../services/stock'

/** A count of the shelf: each drug's counted amount and why it differs (requireChange refuses one that matches the books). Signed with a PIN, or by the key that sends it. */
export default defineApi({ can: 'stock.recount', body: recountInput, handler: ({ db, user, body }) => recount(db, user, body) })
