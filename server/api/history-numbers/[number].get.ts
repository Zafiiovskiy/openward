import { historyNoParam } from '#shared/schemas/patients'
import { findByHistory } from '../../services/patients'

/** Used while admitting: is this history number already on file, and is that patient on the ward? */
export default defineApi({ can: 'patients.move', params: historyNoParam, handler: ({ db, params }) => findByHistory(db, params.number) })
