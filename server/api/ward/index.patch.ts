import { wardPatch } from '#shared/schemas/ward'
import { updateWard } from '../../services/ward'

/** Change the ward's name and the hospital's (printed on the journal): send only what changes; `hospital: null` clears it. */
export default defineApi({ can: 'settings.manage', body: wardPatch, handler: ({ db, user, body }) => updateWard(db, user, body) })
