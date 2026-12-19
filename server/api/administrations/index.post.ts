import { writeOffInput } from '#shared/schemas/administrations'
import { recordWriteOff } from '../../services/administrations'

/** Write off a drug for a patient on a bed, signed with a PIN. Lowers the stock. */
export default defineApi({
  person: true,
  can: 'administrations.write',
  body: writeOffInput,
  handler: ({ db, user, body }) => recordWriteOff(db, user, body),
})
