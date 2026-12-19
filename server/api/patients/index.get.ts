import { patientsQuery } from '#shared/schemas/patients'
import { listPatients } from '../../services/patients'

export default defineApi({
  can: 'patients.view',
  query: patientsQuery,
  handler: ({ db, query }) => listPatients(db, query.status),
})
