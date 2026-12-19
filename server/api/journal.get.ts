import { journalQuery } from '#shared/schemas/administrations'
import { journalForDay } from '../services/administrations'

export default defineApi({
  can: 'journal.view',
  query: journalQuery,
  handler: ({ db, query }) => journalForDay(db, query.date),
})
