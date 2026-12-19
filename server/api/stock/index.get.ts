import { listStock } from '../../services/stock'

/** Every active drug with stock, minimum, week's use, days left and nearest expiry. */
export default defineApi({ can: 'stock.view', handler: ({ db }) => listStock(db) })
