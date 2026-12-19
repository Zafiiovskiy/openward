import { templateSummaries } from '../../services/templates'

/** Clinic templates that can be applied. */
export default definePublicApi({ handler: () => templateSummaries() })
