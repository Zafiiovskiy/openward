import { getBoard } from '../services/board'

/** The bed board: every room and bed with its patient, stay status and place on the plan. */
export default defineApi({
  can: 'beds.view',
  handler: ({ db }) => getBoard(db),
})
