import { listStock } from '../../services/stock'

export default defineApi({ can: 'stock.view', handler: ({ db }) => listStock(db) })
