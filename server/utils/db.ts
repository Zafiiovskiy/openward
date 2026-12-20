import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openDb, type Db } from '../db/client'

/** The database's file name inside the data directory. */
export const DB_FILE = 'openward.db'

/** Where the database file is: `DB_FILE` in the configured data directory. */
export const dbPath = (): string => join(useRuntimeConfig().dataDir, DB_FILE)

let db: Db | undefined

/** The one database connection for this server process. */
export function useDb(): Db {
  if (!db) {
    const { dataDir } = useRuntimeConfig()
    mkdirSync(dataDir, { recursive: true })
    db = openDb(dbPath())
  }
  return db
}
