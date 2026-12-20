import Database from 'better-sqlite3'
import { Kysely, SqliteDialect, sql } from 'kysely'
import { Migrator } from 'kysely/migration'
import { migrations } from './migrations'
import type { DB } from './schema'

/** The database (or a transaction): what every service takes. */
export type Db = Kysely<DB>

/** Opens the SQLite file (or ':memory:' in tests) with the settings OpenWard relies on. */
export function openDb(file: string): Db {
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  return new Kysely<DB>({ dialect: new SqliteDialect({ database: sqlite }) })
}

/**
 * Brings the database up to this version. A database that is newer than this version (the
 * updater rolled back after a failed update) is left as it is: migrations only add, so this
 * version still works on it, and the data written since stays. `newer` names what it skipped.
 */
export async function migrate(db: Db): Promise<{ newer: string[] }> {
  const known = Object.keys(migrations)
  const applied = await appliedMigrations(db)
  const newer = applied.filter((name) => !known.includes(name))
  if (newer.length) {
    const missing = known.filter((name) => !applied.includes(name))
    if (missing.length) throw new Error(`[openward] The database has migrations this version doesn't know (${newer.join(', ')}) and lacks ones it needs (${missing.join(', ')}).`)
    return { newer }
  }
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } })
  const { error } = await migrator.migrateToLatest()
  if (error) throw error
  return { newer: [] }
}

/** The migrations the database has had, oldest first; none for a new file. */
export async function appliedMigrations(db: Db): Promise<string[]> {
  const table = await sql<{ name: string }>`select name from sqlite_master where type = 'table' and name = 'kysely_migration'`.execute(db)
  if (!table.rows.length) return []
  const rows = await sql<{ name: string }>`select name from kysely_migration order by name`.execute(db)
  return rows.rows.map((row) => row.name)
}
