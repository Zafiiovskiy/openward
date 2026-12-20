import { ageYears, DAY_MS, formatDay, localDate } from '../utils/dates'
import { currentLocale, t } from '../i18n'
import type { Condition, ConditionLeaf, ConditionOp, FieldDef, FieldError, FieldValue, FieldValues } from './types'
import { CONDITION_OPS, FIELD_TYPE_TRAITS, isChoice, isSingleChoice } from './types'
import type { Option } from '../types/common'

/**
 * The one engine for custom fields, used by the browser (forms, pages) and the server
 * (validation before every write), so both always agree.
 */

/** Not filled in: null, missing, '' or an empty list. `false` and 0 are answers. */
export const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

const leafOp = (leaf: ConditionLeaf): ConditionOp | undefined => CONDITION_OPS.find((op) => op in leaf)

/**
 * Whether a condition holds for a record's values. A list value (multiselect) matches eq and in
 * when any of its items does; gt, gte, lt and lte compare numbers, or text (so dates) in order.
 */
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

/** Comparisons read the same in every language. */
const OP_SIGN: Partial<Record<ConditionOp, string>> = { neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' }
const joined = (words: string[], key: 'fields.conditions.and' | 'fields.conditions.or' | 'fields.conditions.andNot') => words.join(` ${t(key)} `)

/** "Діагноз: ГЛЛ або ГМЛ", in the words of the fields' own labels and options. */
export function describeCondition(cond: Condition, defs: FieldDef[]): string {
  if ('all' in cond) return joined(cond.all.map((c) => describeCondition(c, defs)), 'fields.conditions.and')
  if ('any' in cond) return joined(cond.any.map((c) => describeCondition(c, defs)), 'fields.conditions.or')
  if ('not' in cond) return t('fields.conditions.not', { condition: describeCondition(cond.not, defs) })
  const def = defs.find((d) => d.key === cond.field)
  const label = def?.label ?? cond.field
  const op = leafOp(cond)
  if (!op) return label
  const word = (x: unknown) => (def?.options.find((o) => o.value === x)?.label ?? (typeof x === 'boolean' ? t(x ? 'fields.values.yes' : 'fields.values.no') : String(x)))
  const target = cond[op]
  if (op === 'empty') return t('fields.conditions.notFilled', { label })
  if (op === 'notEmpty') return t('fields.conditions.filled', { label })
  if (op === 'in') return t('fields.conditions.is', { label, value: joined((target as unknown[]).map(word), 'fields.conditions.or') })
  if (op === 'notIn') return t('fields.conditions.isNot', { label, values: joined((target as unknown[]).map(word), 'fields.conditions.andNot') })
  if (op === 'eq') return t('fields.conditions.is', { label, value: word(target) })
  return t('fields.conditions.compare', { label, op: OP_SIGN[op] ?? op, value: word(target) })
}

/** Shown unless its `visibleWhen` condition fails. */
export const isVisible = (def: FieldDef, values: FieldValues) => !def.visibleWhen || evaluate(def.visibleWhen, values)
/** Required now: always (`required`) or by its `requiredWhen`, and only while shown. Computed fields never are. */
export const isRequired = (def: FieldDef, values: FieldValues) =>
  def.type !== 'computed' && isVisible(def, values) && (def.required || Boolean(def.requiredWhen && evaluate(def.requiredWhen, values)))

/**
 * Computed fields are worked out when shown, never stored.
 * @param today the clock, as a local day (for ages and days since)
 * @returns whole years, whole days, or body surface area in m² (Mosteller, from height in cm and
 * weight in kg, to two decimals); null while an input is missing
 */
export function computeValue(def: FieldDef, values: FieldValues, today = localDate()): number | null {
  if (!def.compute) return null
  const [a, b] = def.compute.from.map((k) => values[k] ?? null)
  switch (def.compute.fn) {
    case 'age_years': return typeof a === 'string' && a ? ageYears(a, today) : null
    case 'days_since': return typeof a === 'string' && a ? Math.max(0, Math.round((Date.parse(today) - Date.parse(a)) / DAY_MS)) : null
    case 'bsa_m2': return typeof a === 'number' && typeof b === 'number' ? Math.round(Math.sqrt((a * b) / 3600) * 100) / 100 : null
  }
}

/** A number as the reader writes it: 27,4 in Ukrainian, 27.4 in English. */
export const decimal = (n: number) => (currentLocale() === 'en' ? String(n) : String(n).replace('.', ','))
const withUnit = (n: number, unit?: string) => `${decimal(n)}${unit ? ` ${unit}` : ''}`

/**
 * A value as a person reads it: "15 років", "27,4 кг", "ГЛЛ", "так"; a dash when empty.
 * @param today the clock for computed fields, as a local day
 */
export function formatValue(def: FieldDef, values: FieldValues, today = localDate()): string {
  const v = def.type === 'computed' ? computeValue(def, values, today) : values[def.key] ?? null
  if (isEmpty(v)) return '—'
  if (def.type === 'computed' && typeof v === 'number') {
    if (def.compute?.fn === 'age_years') return t('fields.values.years', { count: v })
    if (def.compute?.fn === 'days_since') return t('fields.values.days', { count: v })
    return t('fields.values.squareMetres', { value: decimal(v) })
  }
  switch (def.type) {
    case 'boolean': return t(v ? 'fields.values.yes' : 'fields.values.no')
    case 'date': return formatDay(String(v))
    case 'number': return withUnit(Number(v), def.rules.unit)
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
    case 'text': case 'longtext': return typeof raw === 'string' ? { value: raw.trim() || null } : { value: null, bad: t('fields.validation.text') }
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').trim())
      return Number.isFinite(n) ? { value: n } : { value: null, bad: t('fields.validation.number') }
    }
    case 'boolean': return typeof raw === 'boolean' ? { value: raw } : { value: false, bad: t('fields.validation.boolean') }
    case 'date': return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? { value: raw } : { value: null, bad: t('fields.validation.date') }
    case 'select': case 'staff': return typeof raw === 'string' ? { value: raw } : { value: null, bad: t('fields.validation.option') }
    case 'multiselect': return Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? { value: [...new Set(raw as string[])] } : { value: [], bad: t('fields.validation.option') }
    case 'computed': return { value: null }
  }
}

export interface ValidateOptions {
  /** Report problems only for these keys (the section being saved); the rest of the record is still used for conditions. */
  only?: ReadonlySet<string>
  /** Values already stored: an archived option stays valid if it was already there. */
  previous?: FieldValues
  /** The clock for `notFuture` dates, as a local day; today by default. */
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
      report({ field, code: because ? 'required_when' : 'required', message: t(isChoice(def.type) ? 'fields.validation.choose' : 'fields.validation.enter', { label: def.label.toLowerCase() }), because })
      continue
    }
    if (isEmpty(v)) continue
    const r = def.rules
    if (typeof v === 'number') {
      if (r.integer && !Number.isInteger(v)) report({ field, code: 'integer', message: t('fields.validation.integer') })
      else if (r.min !== undefined && v < r.min) report({ field, code: 'min', message: t('fields.validation.min', { value: withUnit(r.min, r.unit) }) })
      else if (r.max !== undefined && v > r.max) report({ field, code: 'max', message: t('fields.validation.max', { value: withUnit(r.max, r.unit) }) })
    }
    const typeMax = FIELD_TYPE_TRAITS[def.type].maxLength
    if (typeof v === 'string' && typeMax !== undefined) {
      const max = r.maxLength ?? typeMax
      if (v.length > max) report({ field, code: 'max_length', message: t('fields.validation.maxLength', { count: max }) })
    }
    if (def.type === 'date' && typeof v === 'string' && r.notFuture && v > today) report({ field, code: 'future', message: t('fields.validation.future') })
    const allowed = (x: string) => def.options.some((o) => o.value === x && (!o.archived || [opts.previous?.[def.key]].flat().includes(x)))
    const choices = () => def.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label }))
    if (isSingleChoice(def.type) && typeof v === 'string' && !allowed(v)) report({ field, code: 'option', message: t('fields.validation.option'), allowed: choices() })
    if (def.type === 'multiselect' && Array.isArray(v) && !v.every(allowed)) report({ field, code: 'option', message: t('fields.validation.option'), allowed: choices() })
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

/**
 * One way to write each condition, so a condition saved through the API reads the same in the
 * editor: on a choice field "equals x" is "one of [x]" and "not equal x" is "not one of [x]".
 */
export function normalizeCondition(cond: Condition, defs: FieldDef[]): Condition {
  if ('all' in cond) return { all: cond.all.map((c) => normalizeCondition(c, defs)) }
  if ('any' in cond) return { any: cond.any.map((c) => normalizeCondition(c, defs)) }
  if ('not' in cond) return { not: normalizeCondition(cond.not, defs) }
  const def = defs.find((d) => d.key === cond.field)
  if (!def || !isChoice(def.type)) return cond
  if (cond.eq !== undefined) return { field: cond.field, in: [cond.eq] }
  if (cond.neq !== undefined) return { field: cond.field, notIn: [cond.neq] }
  return cond
}

/**
 * What is wrong with a condition: a field that isn't there, or a choice value its field never had.
 * Archived fields and options still count: conditions saved before they were archived stay valid.
 */
export function conditionProblems(cond: Condition, defs: FieldDef[]): { field?: string; value?: string; allowed?: Option[] }[] {
  if ('all' in cond) return cond.all.flatMap((c) => conditionProblems(c, defs))
  if ('any' in cond) return cond.any.flatMap((c) => conditionProblems(c, defs))
  if ('not' in cond) return conditionProblems(cond.not, defs)
  const def = defs.find((d) => d.key === cond.field)
  if (!def) return [{ field: cond.field }]
  if (!isChoice(def.type)) return []
  const allowed = def.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label }))
  const values = [cond.eq, cond.neq, ...(cond.in ?? []), ...(cond.notIn ?? [])].filter((v) => v !== undefined).map(String)
  return values.filter((v) => !def.options.some((o) => o.value === v)).map((value) => ({ value, allowed }))
}
