import { templateSummaries } from '../../services/templates'

export default definePublicApi({ handler: () => templateSummaries() })
