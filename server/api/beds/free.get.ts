import { freeBeds } from '../../services/patients'

export default defineApi({
  can: 'patients.move',
  handler: ({ db }) => freeBeds(db),
})
