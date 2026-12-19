import { z } from 'zod'
import { discharge } from '../../../services/patients'

export default defineApi({
  can: 'patients.move',
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => discharge(db, user, params.id),
})
