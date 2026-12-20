import type { Kysely } from 'kysely'

/**
 * Each person's photo, small (the browser crops it to a circle and compresses it to about
 * 20 KB before upload). It lives in the database, so backups carry it like everything else.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('user_avatars')
    .addColumn('user_id', 'text', (c) => c.primaryKey().references('users.id'))
    .addColumn('image', 'blob', (c) => c.notNull())
    .addColumn('mime', 'text', (c) => c.notNull())
    .addColumn('updated_at', 'text', (c) => c.notNull())
    .execute()
}
