import { receiveInput } from '#shared/schemas/stock'
import { receive } from '../../services/stock'

/** Receive a delivery (batch, expiry, source), signed with a PIN. */
export default defineApi({
  person: true,
  can: 'stock.receive', body: receiveInput, handler: ({ db, user, body }) => receive(db, user, body) })
