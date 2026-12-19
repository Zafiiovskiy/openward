import type { Migration } from 'kysely/migration'
import * as m0001 from './0001_init'

/** Migrations only ever add. Never edit one that has shipped; write the next. */
export const migrations: Record<string, Migration> = {
  '0001_init': m0001,
}
