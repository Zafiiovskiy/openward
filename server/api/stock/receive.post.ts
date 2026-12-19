import { receiveInput } from '#shared/schemas/stock'
import { receive } from '../../services/stock'

export default defineApi({ can: 'stock.receive', body: receiveInput, handler: ({ db, user, body }) => receive(db, user, body) })
