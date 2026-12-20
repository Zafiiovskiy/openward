import { signDraftsInput } from '#shared/schemas/administrations'
import { signDrafts } from '../../services/administrations'

/** Sign prepared write-offs with the nurse's PIN: they become journal lines in their name. */
export default defineApi({ person: true, can: 'administrations.write', body: signDraftsInput, handler: ({ db, user, body }) => signDrafts(db, user, body) })
