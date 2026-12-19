import { z } from 'zod'
import { applyTemplate } from '../../services/templates'

export default defineApi({
  can: 'fields.manage',
  body: z.object({ template: z.string().min(1) }),
  handler: ({ db, user, body }) => applyTemplate(db, user, body.template),
})
