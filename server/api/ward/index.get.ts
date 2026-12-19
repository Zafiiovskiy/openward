import { getWard } from '../../services/ward'

/** The ward: rooms, beds and the floor plan, archived ones included. */
export default defineApi({ can: 'beds.view', handler: ({ db }) => getWard(db) })
