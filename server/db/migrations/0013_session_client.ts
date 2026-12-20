import type { Kysely } from 'kysely'

/**
 * Which kind of client a session belongs to: `web` (a browser, the cookie) or `app` (a native
 * app sending `Authorization: Bearer ows_…`), so «Мої пристрої» can tell them apart. Nullable:
 * sessions from before, and the previous release's new ones, read as a browser.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable('sessions').addColumn('client', 'text').execute()
}
