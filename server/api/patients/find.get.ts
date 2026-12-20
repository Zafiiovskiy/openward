import { z } from 'zod'
import { findPatients } from '../../services/patients'

/** The patients a name (in any case, either order), history number or bed may mean (?q=…), best first, with their stay. */
export default defineApi({ can: 'patients.view', query: z.object({ q: z.string().trim().min(1) }), handler: ({ db, query }) => findPatients(db, query.q) })
