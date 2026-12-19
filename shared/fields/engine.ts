import { ageYears, formatDay, localDate } from '../utils/dates'
import { pluralUk } from '../utils/plural'
import type { Condition, ConditionLeaf, ConditionOp, FieldDef, FieldError, FieldValue, FieldValues } from './types'
import { CONDITION_OPS } from './types'

/**
 * The one engine for custom fields, used by the browser (forms, pages) and the server
 * (validation before every write), so both always agree.
 */

export const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

const leafOp = (leaf: ConditionLeaf): ConditionOp | undefined => CONDITION_OPS.find((op) => op in leaf)

/** Evaluate a condition against a record's field values. */
export function evaluate(cond: Condition, values: FieldValues): boolean {
  if ('all' in cond) return cond.all.every((c) => evaluate(c, values))
  if ('any' in cond) return cond.any.some((c) => evaluate(c, values))
  if ('not' in cond) return !evaluate(cond.not, values)
  const op = leafOp(cond)
  const v = values[cond.field] ?? null
  const target = op ? cond[op] : undefined
  const list = Array.isArray(v) ? v : [v]
  switch (op) {
    case 'eq': return list.some((x) => x === target)
    case 'neq': return !list.some((x) => x === target)
    case 'in': return list.some((x) => (target as unknown[]).includes(x))
    case 'notIn': return !list.some((x) => (target as unknown[]).includes(x))
    case 'gt': return typeof v === 'number' ? v > Number(target) : typeof v === 'string' && v > String(target)
    case 'gte': return typeof v === 'number' ? v >= Number(target) : typeof v === 'string' && v >= String(target)
    case 'lt': return typeof v === 'number' ? v < Number(target) : typeof v === 'string' && v < String(target)
    case 'lte': return typeof v === 'number' ? v <= Number(target) : typeof v === 'string' && v <= String(target)
    case 'empty': return isEmpty(v)
    case 'notEmpty': return !isEmpty(v)
    default: return false
  }
}

const OP_WORDS: Record<ConditionOp, string> = {
  eq: '=', neq: '≠', in: '—', notIn: 'не', gt: '>', gte: '≥', lt: '<', lte: '≤', empty: 'не заповнено', notEmpty: 'заповнено',
}

/** "Діагноз: ГЛЛ або ГМЛ", in the words of the fields' own labels and options. */
export function describeCondition(cond: Condition, defs: FieldDef[]): string {
  if ('all' in cond) return cond.all.map((c) => describeCondition(c, defs)).join(' і ')
  if ('any' in cond) return cond.any.map((c) => describeCondition(c, defs)).join(' або ')
  if ('not' in cond) return `не (${describeCondition(cond.not, defs)})`
  const def = defs.find((d) => d.key === cond.field)
  const label = def?.label ?? cond.field
  const op = leafOp(cond)
  if (!op) return label
  const word = (x: unknown) => (def?.options.find((o) => o.value === x)?.label ?? (typeof x === 'boolean' ? (x ? 'так' : 'ні') : String(x)))
  const target = cond[op]
  if (op === 'empty' || op === 'notEmpty') return `${label} ${OP_WORDS[op]}`
  if (op === 'in') return `${label}: ${(target as unknown[]).map(word).join(' або ')}`
  if (op === 'notIn') return `${label}: не ${(target as unknown[]).map(word).join(' і не ')}`
  if (op === 'eq') return `${label}: ${word(target)}`
  return `${label} ${OP_WORDS[op]} ${word(target)}`
}

export const isVisible = (def: FieldDef, values: FieldValues) => !def.visibleWhen || evaluate(def.visibleWhen, values)
export const isRequired = (def: FieldDef, values: FieldValues) =>
  def.type !== 'computed' && isVisible(def, values) && (def.required || Boolean(def.requiredWhen && evaluate(def.requiredWhen, values)))

/** Computed fields are worked out when shown, never stored. */
export function computeValue(def: FieldDef, values: FieldValues, today = localDate()): number | null {
  if (!def.compute) return null
  const [a, b] = def.compute.from.map((k) => values[k] ?? null)
  switch (def.compute.fn) {
    case 'age_years': return typeof a === 'string' && a ? ageYears(a, today) : null
    case 'days_since': return typeof a === 'string' && a ? Math.max(0, Math.round((Date.parse(today) - Date.parse(a)) / 86_400_000)) : null
    case 'bsa_m2': return typeof a === 'number' && typeof b === 'number' ? Math.round(Math.sqrt((a * b) / 3600) * 100) / 100 : null
  }
}

const decimal = (n: number) => String(n).replace('.', ',')

/** A value as a person reads it: "15 років", "27,4 кг", "ГЛЛ", "так". */
export function formatValue(def: FieldDef, values: FieldValues, today = localDate()): string {
  const v = def.type === 'computed' ? computeValue(def, values, today) : values[def.key] ?? null
  if (isEmpty(v)) return '—'
  if (def.type === 'computed' && typeof v === 'number') {
    if (def.compute?.fn === 'age_years') return `${v} ${pluralUk(v, ['рік', 'роки', 'років'])}`
    if (def.compute?.fn === 'days_since') return `${v} ${pluralUk(v, ['день', 'дні', 'днів'])}`
    return `${decimal(v)} м²`
  }
  switch (def.type) {
    case 'boolean': return v ? 'так' : 'ні'
    case 'date': return formatDay(String(v))
    case 'number': return `${decimal(Number(v))}${def.rules.unit ? ` ${def.rules.unit}` : ''}`
    case 'select': case 'staff': return def.options.find((o) => o.value === v)?.label ?? String(v)
    case 'multiselect': return (v as string[]).map((x) => def.options.find((o) => o.value === x)?.label ?? x).join(', ')
    default: return String(v)
  }
}

/** Turn what a form or an API client sent into the stored type ('' → null, '27,4' → 27.4). */
function normalize(def: FieldDef, raw: unknown): { value: FieldValue; bad?: string } {
  // Not given or cleared: stored as null ("not filled in"), so a "no" is only ever someone's answer.
  if (raw === undefined || raw === null || raw === '') return { value: null }
  if (Array.isArray(raw) && raw.length === 0) return { value: def.type === 'multiselect' ? [] : null }
  switch (def.type) {
    case 'text': case 'longtext': return typeof raw === 'string' ? { value: raw.trim() || null } : { value: null, bad: 'Має бути текст' }
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').trim())
      return Number.isFinite(n) ? { value: n } : { value: null, bad: 'Має бути число' }
    }
    case 'boolean': return typeof raw === 'boolean' ? { value: raw } : { value: false, bad: 'Має бути так або ні' }
    case 'date': return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? { value: raw } : { value: null, bad: 'Вкажіть дату' }
    case 'select': case 'staff': return typeof raw === 'string' ? { value: raw } : { value: null, bad: 'Оберіть зі списку' }
    case 'multiselect': return Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? { value: [...new Set(raw as string[])] } : { value: [], bad: 'Оберіть зі списку' }
    case 'computed': return { value: null }
  }
}

export interface ValidateOptions {
  /** Report problems only for these keys (the section being saved); the rest of the record is still used for conditions. */
  only?: ReadonlySet<string>
  /** Values already stored: an archived option stays valid if it was already there. */
  previous?: FieldValues
  today?: string
  /** Prefix for error paths, e.g. "fields" → "fields.diagnosis". */
  path?: string
}

/**
 * Check and clean a record's fields: types, rules, options, required and conditional fields.
 * Hidden fields are cleared, computed ones aren't stored, unknown keys are dropped
 * (values of archived fields are kept as they were).
 */
export function validateFields(defs: FieldDef[], input: Record<string, unknown>, opts: ValidateOptions = {}): { values: FieldValues; errors: FieldError[] } {
  const today = opts.today ?? localDate()
  const path = opts.path ?? 'fields'
  const errors: FieldError[] = []
  const report = (e: FieldError) => { if (!opts.only || opts.only.has(e.field.slice(path.length + 1))) errors.push(e) }
  const values: FieldValues = {}
  for (const def of defs) {
    if (def.archived) { if (opts.previous && def.key in opts.previous) values[def.key] = opts.previous[def.key] ?? null; continue }
    if (def.type === 'computed') continue
    const { value, bad } = normalize(def, input[def.key])
    values[def.key] = value
    if (bad) report({ field: `${path}.${def.key}`, code: 'invalid_type', message: bad })
  }

  for (const def of defs) {
    if (def.archived || def.type === 'computed') continue
    const field = `${path}.${def.key}`
    if (!isVisible(def, values)) { values[def.key] = null; continue }
    const v = values[def.key] ?? null
    if (isRequired(def, values) && isEmpty(v)) {
      const because = !def.required && def.requiredWhen ? describeCondition(def.requiredWhen, defs) : undefined
      report({ field, code: because ? 'required_when' : 'required', message: def.type === 'select' || def.type === 'multiselect' || def.type === 'staff' ? `Оберіть: ${def.label.toLowerCase()}` : `Вкажіть: ${def.label.toLowerCase()}`, because })
      continue
    }
    if (isEmpty(v)) continue
    const r = def.rules
    if (typeof v === 'number') {
      if (r.integer && !Number.isInteger(v)) report({ field, code: 'integer', message: 'Має бути ціле число' })
      else if (r.min !== undefined && v < r.min) report({ field, code: 'min', message: `Не менше ${decimal(r.min)}${r.unit ? ` ${r.unit}` : ''}` })
      else if (r.max !== undefined && v > r.max) report({ field, code: 'max', message: `Не більше ${decimal(r.max)}${r.unit ? ` ${r.unit}` : ''}` })
    }
    if (typeof v === 'string' && (def.type === 'text' || def.type === 'longtext')) {
      const max = r.maxLength ?? (def.type === 'text' ? 200 : 4000)
      if (v.length > max) report({ field, code: 'max_length', message: `Не довше ${max} символів` })
    }
    if (def.type === 'date' && typeof v === 'string' && r.notFuture && v > today) report({ field, code: 'future', message: 'Дата не може бути в майбутньому' })
    const allowed = (x: string) => def.options.some((o) => o.value === x && (!o.archived || [opts.previous?.[def.key]].flat().includes(x)))
    if ((def.type === 'select' || def.type === 'staff') && typeof v === 'string' && !allowed(v)) report({ field, code: 'option', message: 'Оберіть зі списку' })
    if (def.type === 'multiselect' && Array.isArray(v) && !v.every(allowed)) report({ field, code: 'option', message: 'Оберіть зі списку' })
  }
  return { values, errors }
}

/** Fields of one object, in page order, without archived ones. */
export const activeDefs = (defs: FieldDef[], object: FieldDef['object']) =>
  defs.filter((d) => d.object === object && !d.archived).sort((a, b) => a.sort - b.sort)

/** Group fields into their page sections, keeping the order of first appearance. */
export function sections(defs: FieldDef[]): { title: string; defs: FieldDef[] }[] {
  const out: { title: string; defs: FieldDef[] }[] = []
  for (const def of defs) {
    const s = out.find((x) => x.title === def.section) ?? out[out.push({ title: def.section, defs: [] }) - 1]!
    s.defs.push(def)
  }
  return out
}
