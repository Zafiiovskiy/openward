import { sql, type Kysely } from 'kysely'

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('transfers')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('admission_id', 'text', (c) => c.notNull().references('admissions.id'))
    .addColumn('from_bed_id', 'text', (c) => c.notNull().references('beds.id'))
    .addColumn('to_bed_id', 'text', (c) => c.notNull().references('beds.id'))
    .addColumn('moved_at', 'text', (c) => c.notNull())
    .addColumn('user_id', 'text', (c) => c.notNull().references('users.id'))
    .execute()
  await db.schema.createIndex('transfers_admission').on('transfers').column('admission_id').execute()
  await sql.raw(`CREATE TRIGGER transfers_no_update BEFORE UPDATE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers is append-only'); END`).execute(db)
  await sql.raw(`CREATE TRIGGER transfers_no_delete BEFORE DELETE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers is append-only'); END`).execute(db)
  await db.schema.createIndex('audit_log_object').on('audit_log').columns(['object', 'object_id']).execute()
}
