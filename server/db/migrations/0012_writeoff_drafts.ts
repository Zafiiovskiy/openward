import type { Kysely } from 'kysely'

/**
 * Write-offs prepared for signing. An agent (a key) or a person writes down doses already given,
 * from a dictated or photographed list; the nurse who gave them reads them in «На підпис» and signs
 * with their PIN, and only then do they become journal lines. A draft is never the journal: it
 * can be discarded; a signed one points at the journal line it became.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('writeoff_drafts')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('admission_id', 'text', (c) => c.notNull().references('admissions.id'))
    .addColumn('drug_id', 'text', (c) => c.notNull().references('drugs.id'))
    .addColumn('quantity', 'integer', (c) => c.notNull())
    .addColumn('given_at', 'text', (c) => c.notNull())
    // The nurse who gave it, when the list says; then only they can sign it.
    .addColumn('given_by', 'text', (c) => c.references('users.id'))
    .addColumn('note', 'text')
    .addColumn('created_by', 'text', (c) => c.notNull().references('users.id'))
    // The key's name when an agent prepared it.
    .addColumn('created_via', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('administration_id', 'text', (c) => c.references('administrations.id'))
    .addColumn('signed_at', 'text')
    .addColumn('discarded_at', 'text')
    .addColumn('discarded_by', 'text', (c) => c.references('users.id'))
    .execute()
  await db.schema.createIndex('writeoff_drafts_open').on('writeoff_drafts').columns(['signed_at', 'discarded_at']).execute()
}
