import type { Kysely } from 'kysely'

/**
 * Ward computers registered as stations. A station's browser keeps a long-lived key (only its
 * hash is stored) and opens straight to "Хто працює?": a PIN signs in, no password. Any other
 * device signs in with a password. An administrator can revoke a station at any time.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('stations')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('token_hash', 'text', (c) => c.notNull().unique())
    .addColumn('created_by', 'text', (c) => c.notNull().references('users.id'))
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('last_seen_at', 'text')
    .addColumn('revoked_at', 'text')
    .execute()
}
