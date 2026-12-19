import { patientsQuery } from '#shared/schemas/patients'
import { localDate } from '#shared/utils/dates'
import { listPatients } from '../../services/patients'

export default defineApi({
  can: 'patients.view',
  query: patientsQuery,
  handler: ({ db, query }) => listPatients(db, query.status, localDate()),
})
