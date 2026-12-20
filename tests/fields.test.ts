import { beforeEach, describe, expect, it } from 'vitest'
import { computeValue, describeCondition, evaluate, formatValue, validateFields } from '#shared/fields/engine'
import type { FieldDef } from '#shared/fields/types'
import { createFieldInput } from '#shared/schemas/fields'
import { z } from 'zod'
import type { Db } from '../server/db/client'
import { SYSTEM } from '../server/services/audit'
import { createField, listFieldDefs, setFieldArchived, updateField } from '../server/services/fields'
import { createStatus, listStatuses, reorderStatuses, updateStatus } from '../server/services/statuses'
import { applyTemplate } from '../server/services/templates'
import { applyPatch } from '../server/services/errors'
import { freshDb } from './helpers'

const def = (over: Partial<FieldDef>): FieldDef => ({
  id: 'fld_x' as FieldDef['id'], object: 'admission', key: 'x', label: 'X', help: null, type: 'text', options: [], rules: {}, required: false,
  requiredWhen: null, visibleWhen: null, compute: null, section: 'S', sort: 0, showInList: false, askOnAdmit: false, personal: false, archived: false, ...over,
})

describe('field engine', () => {
  const diagnosis = def({ key: 'diagnosis', label: 'Діагноз', type: 'select', options: [{ value: 'all', label: 'ГЛЛ' }, { value: 'nbl', label: 'Нейробластома' }, { value: 'old', label: 'Старе', archived: true }] })
  const protocol = def({ key: 'protocol', label: 'Протокол', type: 'text', visibleWhen: { field: 'diagnosis', in: ['all'] }, requiredWhen: { field: 'diagnosis', in: ['all'] } })
  const weight = def({ key: 'weight', label: 'Вага', type: 'number', rules: { min: 0.5, max: 200, unit: 'кг' } })
  const height = def({ key: 'height', label: 'Зріст', type: 'number' })
  const bsa = def({ key: 'bsa', label: 'Площа', type: 'computed', compute: { fn: 'bsa_m2', from: ['weight', 'height'] } })
  const defs = [diagnosis, protocol, weight, height, bsa]

  it('evaluates conditions and describes them in the fields’ own words', () => {
    expect(evaluate({ all: [{ field: 'a', gt: 2 }, { not: { field: 'b', empty: true } }] }, { a: 3, b: 'x' })).toBe(true)
    expect(evaluate({ any: [{ field: 'a', eq: 1 }, { field: 'c', in: ['y'] }] }, { a: 2, c: ['x', 'y'] })).toBe(true)
    expect(describeCondition({ field: 'diagnosis', in: ['all', 'nbl'] }, defs)).toBe('Діагноз: ГЛЛ або Нейробластома')
  })

  it('requires a field only when its condition holds, and says why', () => {
    expect(validateFields(defs, { diagnosis: 'nbl' }).errors).toEqual([])
    expect(validateFields(defs, { diagnosis: 'all' }).errors).toEqual([{ field: 'fields.protocol', code: 'required_when', message: 'Вкажіть: протокол', because: 'Діагноз: ГЛЛ' }])
  })

  it('clears hidden fields, parses numbers, checks rules and options, and never stores computed values', () => {
    const { values, errors } = validateFields(defs, { diagnosis: 'nbl', protocol: 'stale', weight: '27,4', height: 132, bsa: 99, unknown: 1 })
    expect(errors).toEqual([])
    expect(values).toEqual({ diagnosis: 'nbl', protocol: null, weight: 27.4, height: 132 })
    expect(validateFields(defs, { weight: 900 }).errors[0]).toMatchObject({ field: 'fields.weight', code: 'max', message: 'Не більше 200 кг' })
    expect(validateFields(defs, { diagnosis: 'old' }).errors[0]).toMatchObject({ code: 'option' })
    expect(validateFields(defs, { diagnosis: 'old' }, { previous: { diagnosis: 'old' } }).errors).toEqual([])
    expect(validateFields(defs, { weight: 'abc' }, { only: new Set(['diagnosis']) }).errors).toEqual([])
  })

  it('computes and formats values', () => {
    expect(computeValue(bsa, { weight: 27.4, height: 132 })).toBe(1)
    expect(formatValue(bsa, { weight: 27.4, height: 132 })).toBe('1 м²')
    expect(formatValue(weight, { weight: 27.4 })).toBe('27,4 кг')
    const age = def({ type: 'computed', compute: { fn: 'age_years', from: ['birth_date'] } })
    expect(formatValue(age, { birth_date: '2011-08-05' }, '2026-12-19')).toBe('15 років')
  })
})

describe('field definitions, statuses and templates', () => {
  let db: Db
  beforeEach(async () => { db = await freshDb() })

  it('starts every install with the base fields and statuses; the base template then adds nothing', async () => {
    expect((await listFieldDefs(db)).map((d) => `${d.object}.${d.key}`)).toEqual(['admission.planned_discharge', 'drug.detail', 'patient.patronymic', 'patient.birth_date', 'patient.age'])
    expect((await listStatuses(db)).map((s) => s.key)).toEqual(['treatment', 'isolation', 'leaving', 'discharged'])
    expect(await applyTemplate(db, SYSTEM, { template: 'base' })).toMatchObject({ fields: 0, statuses: 0 })
  })

  it('applies a specialty template once, linking new statuses to existing ones', async () => {
    const first = await applyTemplate(db, SYSTEM, { template: 'peds_onco' })
    expect(first.fields).toBeGreaterThan(10)
    expect(first.statuses).toBe(1)
    expect((await listStatuses(db)).find((s) => s.key === 'treatment')?.next).toContain('transferred_out')
    expect(await applyTemplate(db, SYSTEM, { template: 'peds_onco' })).toMatchObject({ fields: 0, statuses: 0 })
  })

  it('keeps keys and types, archives removed options, and refuses archiving a field others compute from', async () => {
    const { field: f } = await createField(db, SYSTEM, createFieldInput.parse({ object: 'admission', key: 'risk', label: 'Ризик', type: 'select', section: 'Лікування', options: [{ label: 'низький' }, { label: 'високий' }] }))
    expect(f.options.map((o) => o.value)).toEqual(['низький', 'високий'])
    await expect(createField(db, SYSTEM, createFieldInput.parse({ object: 'admission', key: 'risk', label: 'Інше', type: 'text', section: 'S' }))).rejects.toMatchObject({ code: 'key_taken' })
    const { field: updated } = await updateField(db, SYSTEM, f.id, { options: [{ label: 'високий' }] })
    expect(updated.options).toEqual([{ value: 'високий', label: 'високий' }, { value: 'низький', label: 'низький', archived: true }])
    // A change sends only what changes: the label alone keeps the options, section and flags.
    const { field: renamed } = await updateField(db, SYSTEM, f.id, { label: 'Ризик (група)' })
    expect(renamed).toMatchObject({ label: 'Ризик (група)', section: 'Лікування', options: updated.options })
    const birth = (await listFieldDefs(db, 'patient')).find((d) => d.key === 'birth_date')!
    await expect(setFieldArchived(db, SYSTEM, birth.id, { archived: true })).rejects.toMatchObject({ code: 'field_in_use' })
  })

  it('checks conditions and keeps them in one form, whatever wrote them', async () => {
    await applyTemplate(db, SYSTEM, { template: 'peds_onco' })
    const base = { object: 'admission', label: 'Курс', type: 'number', section: 'Лікування' } as const
    const { field } = await createField(db, SYSTEM, createFieldInput.parse({ ...base, key: 'course_no', visibleWhen: { field: 'diagnosis', eq: 'all' } }))
    expect(field.visibleWhen).toEqual({ field: 'diagnosis', in: ['all'] })
    await expect(createField(db, SYSTEM, createFieldInput.parse({ ...base, key: 'course_x', visibleWhen: { field: 'diagnosiz', eq: 'all' } })))
      .rejects.toMatchObject({ errors: [{ field: 'visibleWhen', code: 'condition_field' }] })
    await expect(updateField(db, SYSTEM, field.id, { requiredWhen: { field: 'diagnosis', in: ['ГЛЛ'] } }))
      .rejects.toMatchObject({ errors: [{ field: 'requiredWhen', code: 'condition_value', allowed: expect.arrayContaining([expect.objectContaining({ value: 'all' })]) }] })
  })

  it('keeps exactly one starting status', async () => {
    const extra = await createStatus(db, SYSTEM, { key: 'waiting', label: 'Очікує', tone: 'ballpoint', look: 'occupied', endsStay: false, initial: true, next: ['treatment'] })
    const all = await listStatuses(db)
    expect(all.filter((s) => s.initial).map((s) => s.key)).toEqual(['waiting'])
    await expect(updateStatus(db, SYSTEM, extra.id, { initial: false })).rejects.toMatchObject({ code: 'initial_required' })
    expect((await updateStatus(db, SYSTEM, extra.id, { label: 'Чекає' })).status).toMatchObject({ label: 'Чекає', initial: true, next: ['treatment'] })
    // The first status can't end the stay: that would leave the ward without one.
    await expect(updateStatus(db, SYSTEM, extra.id, { endsStay: true })).rejects.toMatchObject({ code: 'initial_required', field: 'endsStay' })
    // Making another status initial says what it took the place of.
    const other = (await listStatuses(db)).find((s) => s.key === 'treatment')!
    expect((await updateStatus(db, SYSTEM, other.id, { initial: true })).message).toContain('«Чекає» більше не початковий')
    // A status that ends the stay keeps no next steps, and the reply says so.
    const ending = (await listStatuses(db)).find((s) => s.endsStay)!
    expect((await updateStatus(db, SYSTEM, ending.id, { next: ['treatment'] })).ignored).toMatchObject([{ field: 'next', code: 'ends_stay' }])
  })

  it('reorders by the ids sent and keeps every other one after them, each in its own place', async () => {
    const before = (await listStatuses(db)).sort((a, b) => a.sort - b.sort)
    const last = before.at(-1)!
    await reorderStatuses(db, SYSTEM, { ids: [last.id] })
    const after = (await listStatuses(db)).sort((a, b) => a.sort - b.sort)
    expect(after.map((s) => s.id)).toEqual([last.id, ...before.slice(0, -1).map((s) => s.id)])
    expect(new Set(after.map((s) => s.sort)).size).toBe(after.length)
    await expect(reorderStatuses(db, SYSTEM, { ids: ['sts_nope'] })).rejects.toMatchObject({ errors: [{ code: 'unknown_id' }] })
  })
})

describe('migration 0004', () => {
  it('moves old columns into fields and statuses without losing data', async () => {
    const { Migrator } = await import('kysely/migration')
    const { openDb } = await import('../server/db/client')
    const { migrations } = await import('../server/db/migrations')
    const { sql } = await import('kysely')
    const db = openDb(':memory:')
    const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } })
    await migrator.migrateTo('0003_transfers')
    await sql`INSERT INTO wards (id, name, fields) VALUES ('wrd_1', 'W', '{}')`.execute(db)
    await sql`INSERT INTO rooms (id, ward_id, name, kind, sort, fields) VALUES ('rom_1', 'wrd_1', 'Палата 1', 'ward_room', 0, '{}')`.execute(db)
    await sql`INSERT INTO beds (id, room_id, number, sort, in_use, fields) VALUES ('bed_1', 'rom_1', 1, 0, 1, '{}'), ('bed_2', 'rom_1', 2, 1, 1, '{}')`.execute(db)
    await sql`INSERT INTO patients (id, history_no, last_name, first_name, patronymic, birth_date, fields, created_at) VALUES ('pat_1', '1', 'А', 'Б', 'В', '2015-01-02', '{}', 'x'), ('pat_2', '2', 'Г', 'Д', NULL, NULL, '{}', 'x')`.execute(db)
    await sql`INSERT INTO admissions (id, patient_id, bed_id, admitted_at, discharged_at, planned_discharge_on, isolation, fields) VALUES ('adm_1', 'pat_1', 'bed_1', 'x', NULL, '2000-01-01', 0, '{}'), ('adm_2', 'pat_2', 'bed_2', 'x', NULL, NULL, 1, '{}')`.execute(db)
    await sql`INSERT INTO drugs (id, name, detail, unit, fields) VALUES ('drg_1', 'Д', '8 мг', 'амп.', '{}')`.execute(db)
    await migrator.migrateToLatest()

    const p = await db.selectFrom('patients').select(['id', 'fields']).orderBy('id').execute()
    expect(JSON.parse(p[0]!.fields)).toEqual({ patronymic: 'В', birth_date: '2015-01-02' })
    expect(JSON.parse(p[1]!.fields)).toEqual({})
    expect(JSON.parse((await db.selectFrom('drugs').select('fields').executeTakeFirstOrThrow()).fields)).toEqual({ detail: '8 мг' })
    const statuses = new Map((await listStatuses(db)).map((s) => [s.id, s.key]))
    const stays = await db.selectFrom('admissions').select(['id', 'status_id', 'fields']).orderBy('id').execute()
    expect(stays.map((s) => statuses.get(s.status_id))).toEqual(['leaving', 'isolation'])
    expect(JSON.parse(stays[0]!.fields)).toEqual({ planned_discharge: '2000-01-01' })
  })
})

describe('unanswered fields', () => {
  it('stores a field nobody filled in as null, not as "no"', () => {
    const line = def({ key: 'central_line', label: 'Катетер', type: 'boolean' })
    expect(validateFields([line], {}).values).toEqual({ central_line: null })
    expect(validateFields([line], { central_line: false }).values).toEqual({ central_line: false })
    expect(formatValue(line, { central_line: null })).toBe('—')
  })
})

describe('archiving and deleting configuration', () => {
  let db: Db
  beforeEach(async () => {
    db = await freshDb()
    const { seedDemo } = await import('../server/db/seed')
    await seedDemo(db)
  })
  const field = async (object: string, key: string) => (await listFieldDefs(db)).find((d) => d.object === object && d.key === key)!

  it('counts the records that hold a value and the fields that depend on it', async () => {
    const { fieldUsage } = await import('../server/services/fields')
    const weight = await field('admission', 'weight')
    const usage = await fieldUsage(db, weight.id)
    expect(usage.records).toBe(21)
    expect(usage.dependents).toEqual(['Площа тіла: обчислення'])
    const diagnosis = await fieldUsage(db, (await field('admission', 'diagnosis')).id)
    expect(diagnosis.dependents).toEqual(['Протокол: умова показу', 'Протокол: умова обов’язковості'])
  })

  it('deletes a field only from the archive, only without dependents, and only with its name typed when it holds data', async () => {
    const { deleteField } = await import('../server/services/fields')
    const allergies = await field('patient', 'allergies')
    await expect(deleteField(db, SYSTEM, allergies.id, { confirm: undefined })).rejects.toMatchObject({ code: 'not_archived' })
    await setFieldArchived(db, SYSTEM, allergies.id, { archived: true })
    await expect(deleteField(db, SYSTEM, allergies.id, { confirm: 'алергії' })).rejects.toMatchObject({ code: 'confirm_required' })
    await deleteField(db, SYSTEM, allergies.id, { confirm: 'Алергії' })
    const left = await db.selectFrom('patients').select('fields').execute()
    expect(left.some((p) => 'allergies' in JSON.parse(p.fields))).toBe(false)

    const weight = await field('admission', 'weight')
    await expect(setFieldArchived(db, SYSTEM, weight.id, { archived: true })).rejects.toMatchObject({ code: 'field_in_use' })
  })

  it('never deletes a status a stay has had; an unused one goes, and others stop pointing to it', async () => {
    const { deleteStatus } = await import('../server/services/statuses')
    const { setStatusArchived } = await import('../server/services/statuses')
    const statuses = await listStatuses(db)
    const leaving = statuses.find((s) => s.key === 'leaving')!
    await setStatusArchived(db, SYSTEM, statuses.find((s) => s.key === 'transferred_out')!.id, { archived: true })
    await expect(deleteStatus(db, SYSTEM, leaving.id)).rejects.toMatchObject({ code: 'not_archived' })
    const discharged = statuses.find((s) => s.key === 'discharged')!
    await setStatusArchived(db, SYSTEM, discharged.id, { archived: true })
    await expect(deleteStatus(db, SYSTEM, discharged.id)).rejects.toMatchObject({ code: 'status_in_use' })
    const out = statuses.find((s) => s.key === 'transferred_out')!
    await deleteStatus(db, SYSTEM, out.id)
    expect((await listStatuses(db)).find((s) => s.key === 'treatment')?.next).not.toContain('transferred_out')
  })
})

describe('patches', () => {
  const full = z.object({ name: z.string().min(1), note: z.string().nullable() })

  it('keeps what wasn’t sent, clears what was sent as null, and drops keys the record doesn’t have', () => {
    const current = { name: 'Палата 501', note: 'біля поста', internal: 'x' }
    expect(applyPatch(full, current, { note: undefined })).toEqual({ name: 'Палата 501', note: 'біля поста' })
    expect(applyPatch(full, current, { note: null })).toEqual({ name: 'Палата 501', note: null })
    expect(applyPatch(full, current, { name: 'Палата 502', extra: 1 })).toEqual({ name: 'Палата 502', note: 'біля поста' })
    expect(() => applyPatch(full, current, { name: '' })).toThrow()
  })
})
