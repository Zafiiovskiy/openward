import { z } from 'zod'
import { writeOffOptions } from '../../services/administrations'

/** Drugs to offer in the write-off for a stay: every active drug with stock, recent ones first. */
export default defineApi({
  can: 'administrations.write',
  query: z.object({ admissionId: z.string().min(1) }),
  handler: ({ db, query }) => writeOffOptions(db, query.admissionId),
})
