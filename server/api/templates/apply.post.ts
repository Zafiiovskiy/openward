import { applyTemplateInput } from '#shared/schemas/templates'
import { applyTemplate } from '../../services/templates'

/** Apply a clinic template: adds the fields and statuses that are missing; with dryRun, only says what it would add. */
export default defineApi({ can: 'fields.manage', body: applyTemplateInput, handler: ({ db, user, body }) => applyTemplate(db, user, body) })
