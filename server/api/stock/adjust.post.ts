import { adjustInput } from '#shared/schemas/stock'
import { adjust } from '../../services/stock'

/** Correcting the count is a head nurse's step, like correcting someone else's journal line. */
export default defineApi({
  person: true,
  can: 'administrations.correct', body: adjustInput, handler: ({ db, user, body }) => adjust(db, user, body) })
