import { join } from 'node:path'
import { backupStatus } from '../../services/backups'

/** Backup state: where copies go, when the copy last caught up, the database's size and counts. */
export default defineApi({ can: 'settings.manage', handler: ({ db }) => backupStatus(db, join(useRuntimeConfig().dataDir, 'openward.db')) })
