import type { Kysely } from 'kysely'

/**
 * Each person's own preferences, one JSON value per key (the interface language first), so a
 * nurse who reads English keeps it on any computer. The ward's default language is a key in
 * `settings`, next to the security settings.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('user_preferences')
    .addColumn('user_id', 'text', (c) => c.notNull().references('users.id'))
    .addColumn('key', 'text', (c) => c.notNull())
    .addColumn('value', 'text', (c) => c.notNull())
    .addPrimaryKeyConstraint('user_preferences_pk', ['user_id', 'key'])
    .execute()
}
