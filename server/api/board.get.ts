import { localDate } from '#shared/utils/dates'
import { getBoard } from '../services/board'

export default defineApi({
  handler: ({ db }) => getBoard(db, localDate()),
})
