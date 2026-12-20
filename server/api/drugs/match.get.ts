import { z } from 'zod'
import { findDrugs } from '../../services/stock'

/** The ward's drugs a typed or dictated name may mean (?name=…&detail=…), best first: same, other_strength or similar. */
export default defineApi({ can: 'stock.view', query: z.object({ name: z.string().trim().min(1), detail: z.string().optional() }), handler: ({ db, query }) => findDrugs(db, query) })
