import { layoutInput } from '#shared/schemas/ward'
import { saveLayout } from '../../services/ward'

/** Save the floor plan: floor size, room shapes, bed places. Overlaps come back as warnings. */
export default defineApi({ can: 'settings.manage', body: layoutInput, handler: ({ db, user, body }) => saveLayout(db, user, body) })
