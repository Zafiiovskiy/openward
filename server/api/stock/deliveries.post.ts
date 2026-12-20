import { deliveryInput } from '#shared/schemas/stock'
import { receiveDelivery } from '../../services/stock'

/** A whole delivery note: one document and source, its lines. Signed with the receiver's PIN, or by the key that sends it. */
export default defineApi({ can: 'stock.receive', body: deliveryInput, handler: ({ db, user, body }) => receiveDelivery(db, user, body) })
