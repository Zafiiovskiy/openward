import { z } from 'zod'
import { applyTemplate } from '../../services/templates'

/** Apply a clinic template: adds the fields and statuses that are missing. */
export default defineApi({
  can: 'fields.manage',
  body: z.object({ template: z.string().min(1) }),
  handler: ({ db, user, body }) => applyTemplate(db, user, body.template),
})
