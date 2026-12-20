import { adjustInput } from '#shared/schemas/stock'
import { adjust } from '../../services/stock'

/** Recounting the shelf is a head nurse's step: it changes the count without a delivery or a dose. */
export default defineApi({
  person: true,
  can: 'stock.recount', body: adjustInput, handler: ({ db, user, body }) => adjust(db, user, body) })
