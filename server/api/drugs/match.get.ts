import { drugMatchQuery } from '#shared/schemas/stock'
import { findDrugs } from '../../services/stock'

/** The ward's drugs a typed or dictated name may mean (?name=…&detail=…), best first: same, other_strength or similar. */
export default defineApi({ can: 'stock.view', query: drugMatchQuery, handler: ({ db, query }) => findDrugs(db, query) })
