import { patientsQuery } from '#shared/schemas/patients'
import { listPatients } from '../../services/patients'

/** Patients on the ward, discharged, or all (?status=in|out|all), with their list fields. */
export default defineApi({
  can: 'patients.view',
  query: patientsQuery,
  handler: ({ db, query }) => listPatients(db, query.status),
})
