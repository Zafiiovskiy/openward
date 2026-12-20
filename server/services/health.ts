import type { Db } from '../db/client'
import { appliedMigrations } from '../db/client'

/**
 * The version of the API's contract, for apps and scripts. Within a version changes only add
 * (new routes, new fields in replies, new optional input); anything else would be version 2.
 */
export const API_VERSION = 1

/** What the health check answers. */
export interface Health {
  ok: true
  /** The API contract's version (`API_VERSION`). */
  api: typeof API_VERSION
  /** The version this server runs ("dev" for a build from source without one). */
  release: string
  /** The last migration the database has had: newer than this version's after a rollback. */
  schema: string | null
}

/** Answers only when the database can be read. The updater waits for this before it keeps a new version. */
export async function health(db: Db, release: string): Promise<Health> {
  const applied = await appliedMigrations(db)
  return { ok: true, api: API_VERSION, release, schema: applied.at(-1) ?? null }
}
