import { prepareInput } from '#shared/schemas/administrations'
import { prepareWriteOffs } from '../../services/administrations'

/** Write down doses already given, for the nurse who gave them to sign in «На підпис». */
export default defineApi({ can: 'administrations.prepare', body: prepareInput, handler: ({ db, user, body }) => prepareWriteOffs(db, user, body) })
