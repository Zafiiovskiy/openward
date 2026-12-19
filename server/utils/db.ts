import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openDb, type Db } from '../db/client'

let db: Db | undefined

/** The one database connection for this server process. */
export function useDb(): Db {
  if (!db) {
    const { dataDir } = useRuntimeConfig()
    mkdirSync(dataDir, { recursive: true })
    db = openDb(join(dataDir, 'openward.db'))
  }
  return db
}
