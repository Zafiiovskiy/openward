import { auditQuery } from '#shared/schemas/audit'
import { listAudit } from '../../services/audit'
import { AppError } from '../../services/errors'

/** One day of the Журнал дій: who did what and when, in words, newest first; filter by person or kind. */
export default defineApi({
  can: 'settings.manage',
  query: auditQuery,
  handler: ({ db, user, query }) => {
    // The log names patients: a key needs the patient-data mark to read it.
    if (user.via && !user.via.patientData) throw new AppError(403, 'patient_data', 'Журнал дій називає пацієнтів: потрібен ключ, якому дозволено дані пацієнтів.')
    return listAudit(db, query)
  },
})
