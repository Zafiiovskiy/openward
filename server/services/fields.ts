import { newId, type FieldDefId } from '#shared/ids'
import { t } from '#shared/i18n'
import { sql } from 'kysely'
import type { Actor } from './audit'
import { activeDefs, conditionProblems, describeCondition, formatValue, isEmpty, isVisible, normalizeCondition, validateFields, type ValidateOptions } from '#shared/fields/engine'
import { hasOwnOptions, type Condition, type FieldDef, type FieldObject, type FieldOption, type FieldValues, type IgnoredValue, type Usage } from '#shared/fields/types'
import type { z } from 'zod'
import { updateFieldInput, type createFieldInput, type deleteQuery, type fieldOrderInput, type fieldPatch } from '#shared/schemas/fields'
import type { archiveInput } from '#shared/schemas/ward'
import type { Db } from '../db/client'
import type { FieldDefsTable } from '../db/schema'
import { audit } from './audit'
import { AppError, ValidationError, applyPatch, fullOrder, notFound } from './errors'
import { parseJson } from '../utils/json'
import type { Reply } from '#shared/types/reply'

/** A field definition row as the app and the API read it (a staff field's options are filled by `listFieldDefs`). */
export function toDef(row: FieldDefsTable): FieldDef {
  return {
    id: row.id, object: row.object as FieldObject, key: row.key, label: row.label, help: row.help, type: row.type as FieldDef['type'],
    options: parseJson<FieldOption[]>(row.options, []), rules: parseJson(row.rules, {}), required: row.required === 1,
    requiredWhen: parseJson<Condition | null>(row.required_when, null), visibleWhen: parseJson<Condition | null>(row.visible_when, null),
    compute: parseJson(row.compute, null), section: row.section, sort: row.sort, showInList: row.show_in_list === 1,
    askOnAdmit: row.ask_on_admit === 1, personal: row.personal === 1, archived: row.archived_at !== null,
  }
}

/** Every field definition, archived ones included (their values are kept and still shown in history). */
export async function listFieldDefs(db: Db, object?: FieldObject): Promise<FieldDef[]> {
  let q = db.selectFrom('field_defs').selectAll().orderBy('object').orderBy('sort')
  if (object) q = q.where('object', '=', object)
  const defs = (await q.execute()).map(toDef)
  if (!defs.some((d) => d.type === 'staff')) return defs
  // A staff field's options are the ward's people, read now: who is active with a fitting role
  // can be chosen; anyone else stays as an archived option so a value already stored still reads.
  const people = await db.selectFrom('users').select(['id', 'name', 'role', 'active']).orderBy('name').execute()
  for (const d of defs.filter((x) => x.type === 'staff')) {
    d.options = people.map((p) => ({
      value: p.id, label: p.name,
      ...(p.active === 1 && (!d.rules.roles || d.rules.roles.includes(p.role)) ? {} : { archived: true }),
    }))
  }
  return defs
}

/**
 * Field values as people read them ("ALL IC-BFM 2009", "24 кг", "10 років"), next to the raw
 * values (option keys, numbers): an agent reporting to a nurse shouldn't have to decode them.
 * Computed fields (age, body surface) appear here only; archived fields don't (their values stay in the raw ones).
 * @param defs the clinic's field definitions (any objects: only `object`'s are used)
 * @param object whose fields the values are
 * @param values the record's raw values
 * @returns the words for each field that has a value, by key
 */
export function readableFields(defs: FieldDef[], object: FieldObject, values: FieldValues): Record<string, string> {
  const out: Record<string, string> = {}
  for (const d of defs.filter((x) => x.object === object && !x.archived)) {
    const text = formatValue(d, values)
    if (text !== '—') out[d.key] = text
  }
  return out
}

/** Parse a record's stored `fields` column. */
export const readFields = (text: string): FieldValues => parseJson<FieldValues>(text, {})

/**
 * Validate incoming field values for one record against the clinic's definitions, merged with
 * what is stored: the one check behind every form, API call and MCP tool that writes fields.
 * A key no field has is refused (a typo must not read as saved). Throws one ValidationError with
 * every problem; returns the values to store (also as JSON) and the values sent but not stored, with the reason:
 * a field hidden by its condition, archived, or computed.
 * @param stored the record's values as saved (none for a new record)
 * @param opts.path where the values sit in the request, for error fields: `fields` or `stayFields`
 * @param opts.only the keys being saved (one section): problems are reported for these only
 * @returns `{ values, json, ignored, cleared }`: `cleared` names stored values dropped because their field is now hidden
 * @throws ValidationError 422, `unknown_field` for a key no field has
 */
export async function checkFields(db: Db, object: FieldObject, incoming: Record<string, unknown>, stored: FieldValues = {}, opts: ValidateOptions = {}): Promise<{ values: FieldValues; json: string; ignored: IgnoredValue[]; cleared: IgnoredValue[] }> {
  const defs = await listFieldDefs(db, object)
  const path = opts.path ?? 'fields'
  const unknown = Object.keys(incoming).filter((key) => !defs.some((d) => d.key === key))
  if (unknown.length) {
    const known = activeDefs(defs, object).filter((d) => d.type !== 'computed').map((d) => d.key).join(', ')
    throw new ValidationError(unknown.map((key) => ({ field: `${path}.${key}`, code: 'unknown_field', message: t('fields.validation.unknown', { key, known }) })))
  }
  const { values, errors } = validateFields(defs, { ...stored, ...incoming }, { previous: stored, ...opts })
  if (errors.length) throw new ValidationError(errors)
  const ignored: IgnoredValue[] = []
  for (const [key, value] of Object.entries(incoming)) {
    const def = defs.find((d) => d.key === key)!
    const field = `${path}.${key}`
    if (isEmpty(value) || JSON.stringify(value) === JSON.stringify(stored[key] ?? null)) continue
    if (def.archived) ignored.push({ field, code: 'archived', message: t('fields.ignored.archived', { label: def.label }) })
    else if (def.type === 'computed') ignored.push({ field, code: 'computed', message: t('fields.ignored.computed', { label: def.label }) })
    else if (!isVisible(def, values)) ignored.push({ field, code: 'hidden', message: t('fields.ignored.hidden', { label: def.label, because: describeCondition(def.visibleWhen!, defs) }) })
  }
  // A value that was there and is gone because its field is now hidden (a protocol after the diagnosis changed): said, so nobody misses it.
  const cleared: IgnoredValue[] = defs
    .filter((d) => !d.archived && d.type !== 'computed' && !isEmpty(stored[d.key] ?? null) && isEmpty(values[d.key] ?? null) && !isVisible(d, values))
    .map((d) => ({ field: `${path}.${d.key}`, code: 'hidden', message: t('fields.cleared', { label: d.label, because: describeCondition(d.visibleWhen!, defs) }) }))
  return { values, json: JSON.stringify(values), ignored, cleared }
}

const slug = (label: string, taken: Set<string>) => {
  const base = label.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '').slice(0, 40) || 'option'
  let value = base
  for (let i = 2; taken.has(value); i++) value = `${base}_${i}`
  taken.add(value)
  return value
}

/** Options keep their values forever; a removed option is archived so stored values still read. */
function mergeOptions(previous: FieldOption[], incoming: { value?: string; label: string }[]): FieldOption[] {
  const taken = new Set(previous.map((o) => o.value))
  const next: FieldOption[] = incoming.map((o) => {
    const known = previous.find((p) => p.value === o.value) ?? previous.find((p) => p.label === o.label)
    return known ? { value: known.value, label: o.label } : { value: o.value && !taken.has(o.value) ? (taken.add(o.value), o.value) : slug(o.label, taken), label: o.label }
  })
  for (const p of previous) if (!next.some((n) => n.value === p.value)) next.push({ ...p, archived: true })
  return next
}

/**
 * A field's conditions in their one stored form, after checking that every field they name is
 * there and every choice they compare with is one of its options.
 */
function checkConditions(input: { requiredWhen: Condition | null; visibleWhen: Condition | null }, siblings: FieldDef[]) {
  const errors = (['visibleWhen', 'requiredWhen'] as const).flatMap((at) => {
    const cond = input[at]
    return cond
      ? conditionProblems(cond, siblings).map((p) => p.field
          ? { field: at, code: 'condition_field', message: t('fields.errors.conditionField', { key: p.field }) }
          : { field: at, code: 'condition_value', message: t('fields.errors.conditionValue', { value: p.value ?? '' }), allowed: p.allowed })
      : []
  })
  if (errors.length) throw new ValidationError(errors)
  return {
    requiredWhen: input.requiredWhen && normalizeCondition(input.requiredWhen, siblings),
    visibleWhen: input.visibleWhen && normalizeCondition(input.visibleWhen, siblings),
  }
}

function checkDefinition(input: { type: FieldDef['type']; options: unknown[]; compute: FieldDef['compute']; key?: string }, siblings: FieldDef[]) {
  if (hasOwnOptions(input.type) && input.options.length === 0) throw new AppError(422, 'options_required', t('fields.errors.optionsRequired'), 'options')
  if (input.type === 'computed') {
    if (!input.compute) throw new AppError(422, 'compute_required', t('fields.errors.computeRequired'), 'compute')
    const need = input.compute.fn === 'bsa_m2' ? 2 : 1
    if (input.compute.from.length !== need) throw new AppError(422, 'compute_from', t(need === 2 ? 'fields.errors.computeWeightHeight' : 'fields.errors.computeDate'), 'compute')
    for (const key of input.compute.from) if (!siblings.some((s) => s.key === key && !s.archived)) throw new AppError(422, 'compute_from', t('fields.errors.computeMissing', { key }), 'compute')
  }
}

type CreateInput = z.output<typeof createFieldInput>
type FieldPatch = z.input<typeof fieldPatch>

/** One field as every caller reads it: a staff field's options filled from the accounts. */
async function readField(db: Db, id: string): Promise<FieldDef> {
  const def = (await listFieldDefs(db)).find((d) => d.id === id)
  if (!def) throw notFound(t('fields.nouns.field'))
  return def
}

/**
 * Adds a custom field at the end of its object's order. Key and type never change afterwards.
 * @returns `{ id, field, message }`
 * @throws AppError 409 `key_taken` (archived fields' keys too), 422 `options_required`, 422 `compute_required`, 422 `compute_from`, 422 `invalid_input` for a condition naming an unknown field or option
 */
export async function createField(db: Db, user: Actor, input: CreateInput, now = new Date()): Promise<{ id: string; field: FieldDef; message: string }> {
  const siblings = await listFieldDefs(db, input.object)
  if (siblings.some((d) => d.key === input.key)) throw new AppError(409, 'key_taken', t('fields.errors.keyTaken'), 'key')
  checkDefinition(input, siblings)
  const { requiredWhen, visibleWhen } = checkConditions(input, siblings)
  const id = newId('field')
  await db.insertInto('field_defs').values({
    id, object: input.object, key: input.key, label: input.label, help: input.help, type: input.type,
    options: JSON.stringify(input.type === 'staff' ? [] : mergeOptions([], input.options)), rules: JSON.stringify(input.rules), required: input.required ? 1 : 0,
    required_when: requiredWhen ? JSON.stringify(requiredWhen) : null, visible_when: visibleWhen ? JSON.stringify(visibleWhen) : null,
    compute: input.compute ? JSON.stringify(input.compute) : null, section: input.section,
    sort: Math.max(0, ...siblings.map((s) => s.sort)) + 10, show_in_list: input.showInList ? 1 : 0, ask_on_admit: input.askOnAdmit ? 1 : 0,
    personal: input.personal ? 1 : 0, archived_at: null, created_at: now.toISOString(),
  }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'field', objectId: id, data: { object: input.object, key: input.key } }, now)
  return { id, field: await readField(db, id), message: t('fields.messages.added', { label: input.label }) }
}

/**
 * Change a field: only what the patch sends; the rest stays. Key and type never change. Options
 * sent replace the list: ones left out are archived, so values already stored still read.
 * @returns `{ field, message }`: the field as saved
 */
export async function updateField(db: Db, user: Actor, id: string, patch: FieldPatch, now = new Date()): Promise<{ field: FieldDef; message: string }> {
  const row = await db.selectFrom('field_defs').selectAll().where('id', '=', id as FieldDefId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.field'))
  const def = toDef(row)
  const input = applyPatch(updateFieldInput, { ...def, options: def.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label })) }, patch)
  const siblings = (await listFieldDefs(db, def.object)).filter((d) => d.id !== def.id)
  checkDefinition({ ...input, type: def.type }, siblings)
  const { requiredWhen, visibleWhen } = checkConditions(input, siblings)
  await db.updateTable('field_defs').set({
    label: input.label, help: input.help, options: JSON.stringify(def.type === 'staff' ? [] : mergeOptions(def.options, input.options)), rules: JSON.stringify(input.rules),
    required: input.required ? 1 : 0, required_when: requiredWhen ? JSON.stringify(requiredWhen) : null,
    visible_when: visibleWhen ? JSON.stringify(visibleWhen) : null, compute: input.compute ? JSON.stringify(input.compute) : null,
    section: input.section, show_in_list: input.showInList ? 1 : 0, ask_on_admit: input.askOnAdmit ? 1 : 0, personal: input.personal ? 1 : 0,
  }).where('id', '=', def.id).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'field', objectId: def.id, data: { key: def.key } }, now)
  return { field: await readField(db, def.id), message: t('fields.messages.saved', { label: input.label }) }
}

/**
 * Archive or bring back a field. Archived fields keep their values and can't be filled in.
 * @throws AppError 409 `field_in_use` while an active computed field is calculated from it
 */
export async function setFieldArchived(db: Db, user: Actor, id: string, { archived }: z.output<typeof archiveInput>, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('field_defs').select(['id', 'object', 'key']).where('id', '=', id as FieldDefId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.field'))
  if (archived) {
    const users = (await listFieldDefs(db, row.object as FieldObject)).filter((d) => !d.archived && d.compute?.from.includes(row.key))
    if (users.length) throw new AppError(409, 'field_in_use', t('fields.errors.usedInCompute', { fields: users.map((u) => u.label).join(', ') }))
  }
  await db.updateTable('field_defs').set({ archived_at: archived ? now.toISOString() : null }).where('id', '=', row.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'field', objectId: row.id, data: { key: row.key } }, now)
  return { message: t(archived ? 'fields.messages.archived' : 'fields.messages.restored') }
}

/** Change the order of one object's fields: the ids sent first, every other field after them in its old order. */
export async function reorderFields(db: Db, user: Actor, { object, ids: sent }: z.output<typeof fieldOrderInput>, now = new Date()): Promise<Reply> {
  const ids = fullOrder((await listFieldDefs(db, object)).sort((a, b) => a.sort - b.sort).map((d) => d.id as string), sent)
  await db.transaction().execute(async (trx) => {
    for (const [i, id] of ids.entries()) await trx.updateTable('field_defs').set({ sort: (i + 1) * 10 }).where('id', '=', id as FieldDefId).where('object', '=', object).execute()
  })
  await audit(db, { userId: user.id, action: 'reorder', object: 'field', objectId: object }, now)
  return { message: t('fields.messages.orderSaved') }
}

export { activeDefs }

/** A drug's list fields as one line ("8 мг/4 мл, ампула"), for cards and the journal. */
export function drugDetail(defs: FieldDef[], fieldsJson: string): string {
  const values = readFields(fieldsJson)
  return activeDefs(defs, 'drug').filter((d) => d.showInList).map((d) => (values[d.key] === null || values[d.key] === undefined || values[d.key] === '' ? '' : formatValue(d, values)))
    .filter(Boolean).join(', ')
}

/* ---------- usage and deletion ---------- */

const TABLE: Record<FieldObject, 'patients' | 'admissions' | 'drugs'> = { patient: 'patients', admission: 'admissions', drug: 'drugs' }

const mentions = (cond: Condition | null, key: string): boolean => {
  if (!cond) return false
  if ('all' in cond) return cond.all.some((c) => mentions(c, key))
  if ('any' in cond) return cond.any.some((c) => mentions(c, key))
  if ('not' in cond) return mentions(cond.not, key)
  return cond.field === key
}

/** Other active fields that read this one: calculations and show/require conditions. */
function dependentsOf(def: FieldDef, siblings: FieldDef[]): string[] {
  return siblings.filter((s) => s.id !== def.id && !s.archived).flatMap((s) => [
    ...(s.compute?.from.includes(def.key) ? [t('fields.usage.compute', { label: s.label })] : []),
    ...(mentions(s.visibleWhen, def.key) ? [t('fields.usage.visible', { label: s.label })] : []),
    ...(mentions(s.requiredWhen, def.key) ? [t('fields.usage.required', { label: s.label })] : []),
  ])
}

/** How many records hold a value for this field (for a calculated field: for what it is calculated from). */
export async function fieldUsage(db: Db, id: string): Promise<Usage> {
  const row = await db.selectFrom('field_defs').selectAll().where('id', '=', id as FieldDefId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.field'))
  const def = toDef(row)
  const siblings = await listFieldDefs(db, def.object)
  const key = def.type === 'computed' ? def.compute?.from[0] ?? def.key : def.key
  const path = `$.${key}`
  const result = await sql<{ n: number }>`SELECT count(*) AS n FROM ${sql.table(TABLE[def.object])}
    WHERE json_extract(fields, ${path}) IS NOT NULL
      AND CASE json_type(fields, ${path}) WHEN 'text' THEN json_extract(fields, ${path}) <> '' WHEN 'array' THEN json_array_length(fields, ${path}) > 0 ELSE 1 END`.execute(db)
  return { records: Number(result.rows[0]?.n ?? 0), dependents: dependentsOf(def, siblings) }
}

/**
 * Delete a field for good (administrators only, after archiving). Refused while other fields
 * depend on it. Its stored values are removed from every record; the change history keeps
 * what was written. `confirm` must repeat the field's name when records hold values.
 * @throws AppError 409 `not_archived`, 409 `field_in_use`, 422 `confirm_required`
 */
export async function deleteField(db: Db, user: Actor, id: string, { confirm }: z.output<typeof deleteQuery>, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('field_defs').selectAll().where('id', '=', id as FieldDefId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.field'))
  const def = toDef(row)
  if (!def.archived) throw new AppError(409, 'not_archived', t('fields.errors.notArchived'))
  const usage = await fieldUsage(db, id)
  if (usage.dependents.length) throw new AppError(409, 'field_in_use', t('fields.errors.dependents', { list: usage.dependents.join(', ') }))
  if (usage.records > 0 && def.type !== 'computed' && confirm?.trim() !== def.label) throw new AppError(422, 'confirm_required', t('fields.errors.confirmName', { label: def.label }), 'confirm')
  await db.transaction().execute(async (trx) => {
    if (def.type !== 'computed') await sql`UPDATE ${sql.table(TABLE[def.object])} SET fields = json_remove(fields, ${`$.${def.key}`})`.execute(trx)
    await trx.deleteFrom('field_defs').where('id', '=', def.id).execute()
  })
  await audit(db, { userId: user.id, action: 'delete', object: 'field', objectId: def.id, data: { object: def.object, key: def.key, label: def.label, records: usage.records } }, now)
  return { message: t('fields.messages.deleted', { label: def.label }) }
}
