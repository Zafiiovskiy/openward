import { writeOffInput } from '#shared/schemas/administrations'
import { recordWriteOff } from '../../services/administrations'

export default defineApi({
  can: 'administrations.write',
  body: writeOffInput,
  handler: ({ db, user, body }) => recordWriteOff(db, user, body),
})
