import { listKeys } from '../../services/keys'

/** API keys: who owns each, what it may do, whether it may see patients' data, when it was last used. */
export default defineApi({ person: true, can: 'settings.manage', handler: ({ db }) => listKeys(db) })
