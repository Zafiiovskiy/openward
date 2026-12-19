import type { Kysely } from 'kysely'

/**
 * Ward-wide settings as key and JSON value (the security settings first), a lock on a
 * session left idle at the shared station, and the length of each person's PIN, so the
 * ward can move from 4 to 6 digits without locking anyone out.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('settings')
    .addColumn('key', 'text', (c) => c.primaryKey())
    .addColumn('value', 'text', (c) => c.notNull())
    .execute()
  await db.schema.alterTable('sessions').addColumn('locked_at', 'text').execute()
  await db.schema.alterTable('users').addColumn('pin_length', 'integer').execute()
}
