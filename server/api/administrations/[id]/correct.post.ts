import { z } from 'zod'
import { correctInput } from '#shared/schemas/stock'
import { correctAdministration } from '../../../services/administrations'

/** Correct a journal line: the right quantity and a reason, signed with a PIN. The original stays. */
export default defineApi({
  person: true,
  can: 'administrations.write',
  params: z.object({ id: z.string() }),
  body: correctInput,
  handler: ({ db, user, params, body }) => correctAdministration(db, user, params.id, body),
})
