import { journalQuery } from '#shared/schemas/administrations'
import { journalForDay } from '../services/administrations'

/** The write-off journal for one day (?date=YYYY-MM-DD), corrections next to the lines they correct. */
export default defineApi({
  can: 'journal.view',
  query: journalQuery,
  handler: ({ db, query }) => journalForDay(db, query.date),
})
