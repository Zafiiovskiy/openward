import { listStatuses } from '../../services/statuses'

export default defineApi({ handler: ({ db }) => listStatuses(db) })
