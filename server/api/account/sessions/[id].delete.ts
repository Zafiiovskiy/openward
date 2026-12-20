import { z } from 'zod'
import { endDevice } from '../../../services/sessions'

/** Sign one of your devices out (a lost phone, a browser left signed in). */
export default defineApi({
  person: true,
  params: z.object({ id: z.string() }),
  handler: ({ db, user, params }) => endDevice(db, user, params.id),
})
