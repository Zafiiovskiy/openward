import { journalQuery } from '#shared/schemas/administrations'
import { journalForDay } from '../services/administrations'

/** The write-off journal for one day (?date=YYYY-MM-DD), each correction under the line it corrects, with whether the reader may correct each line. */
export default defineApi({ can: 'journal.view', query: journalQuery, handler: ({ db, user, query }) => journalForDay(db, user, query.date) })
