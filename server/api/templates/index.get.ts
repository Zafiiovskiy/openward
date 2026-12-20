import { templatesQuery } from '#shared/schemas/templates'
import { listTemplates } from '../../services/templates'

/** Clinic templates that can be applied; `?full=true` brings each one's fields and statuses. */
export default definePublicApi({ query: templatesQuery, handler: ({ query }) => listTemplates(query) })
