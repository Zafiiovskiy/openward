import { getBoard } from '../services/board'

export default defineApi({
  can: 'beds.view',
  handler: ({ db }) => getBoard(db),
})
