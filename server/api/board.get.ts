import { localDate } from '#shared/utils/dates'
import { getBoard } from '../services/board'

export default defineApi({
  can: 'beds.view',
  handler: ({ db }) => getBoard(db, localDate()),
})
