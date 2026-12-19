import type { Kysely } from 'kysely'

/** Rooms and beds are archived, never deleted: stays and the journal point at them. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('rooms').addColumn('archived_at', 'text').execute()
  await db.schema.alterTable('beds').addColumn('archived_at', 'text').execute()
}
