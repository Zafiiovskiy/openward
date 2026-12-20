import { listSigners } from '../../services/administrations'

/** The people who can sign write-offs: whom a prepared write-off may name as the nurse who gave it. */
export default defineApi({ can: 'administrations.prepare', handler: ({ db }) => listSigners(db) })
