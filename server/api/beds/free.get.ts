import { freeBeds } from '../../services/patients'

/** Beds a patient can be put in now. */
export default defineApi({
  can: 'patients.move',
  handler: ({ db }) => freeBeds(db),
})
