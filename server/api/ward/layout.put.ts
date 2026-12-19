import { layoutInput } from '#shared/schemas/ward'
import { saveLayout } from '../../services/ward'

/** Save the floor plan: floor size, room shapes with doors and windows, bed places. Overlapping rooms or beds are refused. */
export default defineApi({ can: 'settings.manage', body: layoutInput, handler: ({ db, user, body }) => saveLayout(db, user, body) })
