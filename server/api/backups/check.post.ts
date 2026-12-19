import { join } from 'node:path'
import { checkRestore } from '../../services/backups'

/** Restore the backup into a temporary file and check it is whole and up to date. The live data is not touched. */
export default defineApi({ person: true, can: 'settings.manage', handler: ({ db, user }) => checkRestore(db, user, join(useRuntimeConfig().dataDir, 'openward.db')) })
