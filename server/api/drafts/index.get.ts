import { draftsQuery } from '#shared/schemas/administrations'
import { listDrafts } from '../../services/administrations'

/** Write-offs waiting to be signed, oldest dose first (?mine=true: the signed-in nurse's and those naming nobody). */
export default defineApi({ can: 'journal.view', query: draftsQuery, handler: ({ db, user, query }) => listDrafts(db, query.mine === 'true' ? user.id : undefined) })
