import { sql, type Kysely } from 'kysely'
import { newId } from '#shared/ids'

/**
 * Custom field definitions and stay statuses. Moves what used to be columns into them:
 * patronymic and birth date (patient), drug details, isolation and planned discharge (stay).
 * The old columns stay in place (migrations only add) but are no longer read or written.
 * The data here is frozen on purpose: later template changes must not change this migration.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.createTable('field_defs')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('object', 'text', (c) => c.notNull())
    .addColumn('key', 'text', (c) => c.notNull())
    .addColumn('label', 'text', (c) => c.notNull())
    .addColumn('help', 'text')
    .addColumn('type', 'text', (c) => c.notNull())
    .addColumn('options', 'text', (c) => c.notNull().defaultTo('[]'))
    .addColumn('rules', 'text', (c) => c.notNull().defaultTo('{}'))
    .addColumn('required', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('required_when', 'text')
    .addColumn('visible_when', 'text')
    .addColumn('compute', 'text')
    .addColumn('section', 'text', (c) => c.notNull())
    .addColumn('sort', 'integer', (c) => c.notNull())
    .addColumn('show_in_list', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('ask_on_admit', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('personal', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('archived_at', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .execute()
  await db.schema.createIndex('field_defs_object_key').on('field_defs').columns(['object', 'key']).unique().execute()

  await db.schema.createTable('statuses')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('object', 'text', (c) => c.notNull())
    .addColumn('key', 'text', (c) => c.notNull())
    .addColumn('label', 'text', (c) => c.notNull())
    .addColumn('tone', 'text', (c) => c.notNull())
    .addColumn('look', 'text', (c) => c.notNull())
    .addColumn('ends_stay', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('initial', 'integer', (c) => c.notNull().defaultTo(0))
    .addColumn('next', 'text', (c) => c.notNull().defaultTo('[]'))
    .addColumn('sort', 'integer', (c) => c.notNull())
    .addColumn('archived_at', 'text')
    .execute()
  await db.schema.createIndex('statuses_object_key').on('statuses').columns(['object', 'key']).unique().execute()

  await db.schema.alterTable('admissions').addColumn('status_id', 'text', (c) => c.references('statuses.id')).execute()

  const at = new Date().toISOString()
  const field = (object: string, key: string, label: string, type: string, sort: number, extra: Record<string, unknown> = {}) => ({
    id: newId('field'), object, key, label, help: null, type, options: '[]', rules: '{}', required: 0, required_when: null, visible_when: null,
    compute: null, section: 'Основні дані', sort, show_in_list: 0, ask_on_admit: 0, personal: 0, archived_at: null, created_at: at, ...extra,
  })
  await (db as Kysely<Record<string, Record<string, unknown>>>).insertInto('field_defs').values([
    field('patient', 'patronymic', 'По батькові', 'text', 10, { ask_on_admit: 1, personal: 1 }),
    field('patient', 'birth_date', 'Дата народження', 'date', 20, { ask_on_admit: 1, personal: 1, rules: JSON.stringify({ notFuture: true }) }),
    field('patient', 'age', 'Вік', 'computed', 30, { show_in_list: 1, compute: JSON.stringify({ fn: 'age_years', from: ['birth_date'] }) }),
    field('admission', 'planned_discharge', 'Планова виписка', 'date', 10, { section: 'Перебування' }),
    field('drug', 'detail', 'Дозування і форма', 'text', 10, { show_in_list: 1, help: 'Наприклад, 8 мг/4 мл, ампула' }),
  ]).execute()

  const ids = { treatment: newId('status'), isolation: newId('status'), leaving: newId('status'), discharged: newId('status') }
  const status = (key: keyof typeof ids, label: string, tone: string, look: string, sort: number, next: (keyof typeof ids)[], extra: Record<string, unknown> = {}) => ({
    id: ids[key], object: 'admission', key, label, tone, look, ends_stay: 0, initial: 0, next: JSON.stringify(next), sort, archived_at: null, ...extra,
  })
  await (db as Kysely<Record<string, Record<string, unknown>>>).insertInto('statuses').values([
    status('treatment', 'На лікуванні', 'neutral', 'occupied', 10, ['isolation', 'leaving', 'discharged'], { initial: 1 }),
    status('isolation', 'Ізоляція', 'marigold', 'isolation', 20, ['treatment', 'leaving', 'discharged']),
    status('leaving', 'Виписка сьогодні', 'ballpoint', 'leaving', 30, ['treatment', 'discharged']),
    status('discharged', 'Виписано', 'neutral', 'occupied', 40, [], { ends_stay: 1 }),
  ]).execute()

  // Move the old columns' data into fields and statuses.
  await sql`UPDATE patients SET fields = json_set(fields, '$.patronymic', patronymic) WHERE patronymic IS NOT NULL AND patronymic <> ''`.execute(db)
  await sql`UPDATE patients SET fields = json_set(fields, '$.birth_date', birth_date) WHERE birth_date IS NOT NULL`.execute(db)
  await sql`UPDATE drugs SET fields = json_set(fields, '$.detail', detail) WHERE detail <> ''`.execute(db)
  await sql`UPDATE admissions SET fields = json_set(fields, '$.planned_discharge', planned_discharge_on) WHERE planned_discharge_on IS NOT NULL`.execute(db)
  await sql`UPDATE admissions SET status_id = CASE
    WHEN discharged_at IS NOT NULL THEN ${ids.discharged}
    WHEN isolation = 1 THEN ${ids.isolation}
    WHEN planned_discharge_on IS NOT NULL AND planned_discharge_on <= date('now', 'localtime') THEN ${ids.leaving}
    ELSE ${ids.treatment} END`.execute(db)
}
