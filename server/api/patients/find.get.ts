import { findPatientsQuery } from '#shared/schemas/patients'
import { findPatients } from '../../services/patients'

/** The patients a name (in any case, either order), history number or bed may mean (?q=…), best first, with their stay. */
export default defineApi({ can: 'patients.view', query: findPatientsQuery, handler: ({ db, query }) => findPatients(db, query) })
