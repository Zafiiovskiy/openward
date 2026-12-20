import { deliveryInput } from '#shared/schemas/stock'
import { receiveDelivery } from '../../services/stock'

/** Receive a delivery note: one document and source, its lines (one or many). Signed with the receiver's PIN, or by the key that sends it. */
export default defineApi({ can: 'stock.receive', body: deliveryInput, handler: ({ db, user, body }) => receiveDelivery(db, user, body) })
