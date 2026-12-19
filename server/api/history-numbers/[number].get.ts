import { z } from 'zod'
import { historyNo } from '#shared/schemas/patients'
import { findByHistory } from '../../services/patients'

/** Used while admitting: is this history number already on file, and is that patient on the ward? */
export default defineApi({
  can: 'patients.move',
  params: z.object({ number: historyNo }),
  handler: async ({ db, params }) => ({ patient: await findByHistory(db, decodeURIComponent(params.number)) }),
})
