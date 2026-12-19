import { z } from 'zod'
import { drugQuery } from '#shared/schemas/stock'
import { getDrug } from '../../services/stock'

export default defineApi({
  can: 'stock.view',
  params: z.object({ id: z.string() }),
  query: drugQuery,
  handler: ({ db, params, query }) => getDrug(db, params.id, query.month),
})
