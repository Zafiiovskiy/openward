import { discardDraftsInput } from '#shared/schemas/administrations'
import { discardDrafts } from '../../services/administrations'

/** Discard prepared write-offs: nothing reaches the journal. */
export default defineApi({ can: 'administrations.prepare', body: discardDraftsInput, handler: ({ db, user, body }) => discardDrafts(db, user, body) })
