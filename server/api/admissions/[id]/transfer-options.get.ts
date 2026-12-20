import { z } from 'zod'
import { transferOptions } from '../../../services/patients'

/** Where a stay can be moved: free beds, and beds whose patient it can change places with. */
export default defineApi({ can: 'patients.move', params: z.object({ id: z.string() }), handler: ({ db, params }) => transferOptions(db, params.id) })
