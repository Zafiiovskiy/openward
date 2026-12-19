import { listStatuses } from '../../services/statuses'

/** Every stay status with the statuses allowed after it. */
export default defineApi({ handler: ({ db }) => listStatuses(db) })
