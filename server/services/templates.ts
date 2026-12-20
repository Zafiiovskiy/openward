import type { Actor } from './audit'
import type { CreateFieldInput } from '#shared/schemas/fields'
import { createFieldInput, statusInput } from '#shared/schemas/fields'
import { t, type MessageKey } from '#shared/i18n'
import type { z } from 'zod'
import type { applyTemplateInput, templatesQuery } from '#shared/schemas/templates'
import type { Db } from '../db/client'
import { audit } from './audit'
import { notFound } from './errors'
import { createField, listFieldDefs } from './fields'
import { createStatus, listStatuses, updateStatus } from './statuses'

/**
 * Ready-made setups a clinic applies once (at first setup or from Settings) and then adjusts.
 * Applying adds only what is missing, matched by key, so it is safe to apply twice.
 * Templates are data: a new specialty is a new entry here (and its words in
 * `shared/i18n/<locale>/fields.ts`, under `templates`), not new code.
 *
 * A template's words are message keys, translated when it is listed or applied: a ward set up
 * in English gets English labels, a Ukrainian ward Ukrainian ones. What is created is then the
 * ward's own data and stays as written. Keys never change.
 */

type FieldRulesInput = NonNullable<CreateFieldInput['rules']>
/** A template's field: like `create_field`'s input, with message keys for its words. */
export interface TemplateField extends Omit<CreateFieldInput, 'label' | 'help' | 'section' | 'options' | 'rules'> {
  label: MessageKey
  help?: MessageKey
  section: MessageKey
  options?: { value: string; label: MessageKey }[]
  rules?: Omit<FieldRulesInput, 'unit'> & { unit?: MessageKey }
}
/** A template's status: like `create_status`'s input, with a message key for its label. */
export type TemplateStatus = Omit<z.input<typeof statusInput>, 'label'> & { label: MessageKey }

/** A ready-made setup for one kind of ward. */
export interface ClinicTemplate {
  key: string
  name: MessageKey
  description: MessageKey
  fields: TemplateField[]
  statuses: TemplateStatus[]
}

/** A template's field or status in the current language, ready to create. */
const fieldIn = (f: TemplateField): CreateFieldInput => ({
  ...f,
  label: t(f.label),
  section: t(f.section),
  ...(f.help ? { help: t(f.help) } : {}),
  ...(f.options ? { options: f.options.map((o) => ({ value: o.value, label: t(o.label) })) } : {}),
  ...(f.rules ? { rules: { ...f.rules, ...(f.rules.unit ? { unit: t(f.rules.unit) } : {}) } } : {}),
})
const statusIn = (s: TemplateStatus): z.input<typeof statusInput> => ({ ...s, label: t(s.label) })

/** The template in the current language. */
function localized(template: ClinicTemplate) {
  return {
    key: template.key,
    name: t(template.name),
    description: t(template.description),
    fields: template.fields.map(fieldIn),
    statuses: template.statuses.map(statusIn),
  }
}

const MAIN: MessageKey = 'fields.templates.sections.main'
const STAY: MessageKey = 'fields.templates.sections.stay'
const TREATMENT: MessageKey = 'fields.templates.sections.treatment'
const CONDITION: MessageKey = 'fields.templates.sections.condition'
const PARENTS: MessageKey = 'fields.templates.sections.parents'

const BASE_FIELDS: TemplateField[] = [
  { object: 'patient', key: 'patronymic', label: 'fields.templates.fields.patronymic.label', type: 'text', section: MAIN, askOnAdmit: true, personal: true },
  { object: 'patient', key: 'birth_date', label: 'fields.templates.fields.birth_date.label', type: 'date', section: MAIN, rules: { notFuture: true }, askOnAdmit: true, personal: true },
  { object: 'patient', key: 'age', label: 'fields.templates.fields.age.label', type: 'computed', section: MAIN, compute: { fn: 'age_years', from: ['birth_date'] }, showInList: true },
  { object: 'admission', key: 'planned_discharge', label: 'fields.templates.fields.planned_discharge.label', type: 'date', section: STAY },
  { object: 'drug', key: 'detail', label: 'fields.templates.fields.detail.label', type: 'text', section: MAIN, help: 'fields.templates.fields.detail.help', showInList: true },
]

const BASE_STATUSES: TemplateStatus[] = [
  { key: 'treatment', label: 'fields.templates.statuses.treatment', tone: 'neutral', look: 'occupied', initial: true, next: ['isolation', 'leaving', 'discharged'] },
  { key: 'isolation', label: 'fields.templates.statuses.isolation', tone: 'marigold', look: 'isolation', next: ['treatment', 'leaving', 'discharged'] },
  { key: 'leaving', label: 'fields.templates.statuses.leaving', tone: 'ballpoint', look: 'leaving', next: ['treatment', 'discharged'] },
  { key: 'discharged', label: 'fields.templates.statuses.discharged', tone: 'neutral', look: 'occupied', endsStay: true },
]

const ACUTE_LEUKEMIA = { field: 'diagnosis', in: ['all', 'aml'] }

/** The templates on offer, at first setup and in Settings › Поля. */
export const TEMPLATES: ClinicTemplate[] = [
  {
    key: 'base',
    name: 'fields.templates.list.base.name',
    description: 'fields.templates.list.base.description',
    fields: BASE_FIELDS,
    statuses: BASE_STATUSES,
  },
  {
    key: 'peds_onco',
    name: 'fields.templates.list.peds_onco.name',
    description: 'fields.templates.list.peds_onco.description',
    fields: [
      ...BASE_FIELDS,
      { object: 'patient', key: 'allergies', label: 'fields.templates.fields.allergies.label', type: 'text', section: MAIN, help: 'fields.templates.fields.allergies.help' },
      { object: 'patient', key: 'mother', label: 'fields.templates.fields.mother.label', type: 'text', section: PARENTS, help: 'fields.templates.fields.mother.help', personal: true },
      { object: 'patient', key: 'father', label: 'fields.templates.fields.father.label', type: 'text', section: PARENTS, help: 'fields.templates.fields.father.help', personal: true },
      { object: 'patient', key: 'with_child', label: 'fields.templates.fields.with_child.label', type: 'select', section: PARENTS, options: [
        { value: 'mother', label: 'fields.templates.fields.with_child.options.mother' }, { value: 'father', label: 'fields.templates.fields.with_child.options.father' },
        { value: 'other', label: 'fields.templates.fields.with_child.options.other' }, { value: 'none', label: 'fields.templates.fields.with_child.options.none' },
      ] },
      { object: 'admission', key: 'diagnosis', label: 'fields.templates.fields.diagnosis.label', type: 'select', section: TREATMENT, required: true, askOnAdmit: true, showInList: true, options: [
        { value: 'all', label: 'fields.templates.fields.diagnosis.options.all' }, { value: 'aml', label: 'fields.templates.fields.diagnosis.options.aml' },
        { value: 'hodgkin', label: 'fields.templates.fields.diagnosis.options.hodgkin' }, { value: 'nbl', label: 'fields.templates.fields.diagnosis.options.nbl' },
        { value: 'other', label: 'fields.templates.fields.diagnosis.options.other' },
      ] },
      { object: 'admission', key: 'protocol', label: 'fields.templates.fields.protocol.label', type: 'select', section: TREATMENT, visibleWhen: ACUTE_LEUKEMIA, requiredWhen: ACUTE_LEUKEMIA, options: [
        { value: 'all_ic_bfm_2009', label: 'fields.templates.fields.protocol.options.all_ic_bfm_2009' }, { value: 'aml_bfm_2019', label: 'fields.templates.fields.protocol.options.aml_bfm_2019' },
        { value: 'other', label: 'fields.templates.fields.protocol.options.other' },
      ] },
      { object: 'admission', key: 'attending_doctor', label: 'fields.templates.fields.attending_doctor.label', type: 'staff', section: TREATMENT, rules: { roles: ['doctor', 'head_of_ward'] }, askOnAdmit: true },
      { object: 'admission', key: 'block', label: 'fields.templates.fields.block.label', type: 'text', section: TREATMENT, help: 'fields.templates.fields.block.help' },
      { object: 'admission', key: 'block_day', label: 'fields.templates.fields.block_day.label', type: 'number', section: TREATMENT, rules: { integer: true, min: 1, max: 365 } },
      { object: 'admission', key: 'risk_group', label: 'fields.templates.fields.risk_group.label', type: 'select', section: TREATMENT, options: [
        { value: 'standard', label: 'fields.templates.fields.risk_group.options.standard' }, { value: 'medium', label: 'fields.templates.fields.risk_group.options.medium' },
        { value: 'high', label: 'fields.templates.fields.risk_group.options.high' },
      ] },
      { object: 'admission', key: 'weight', label: 'fields.templates.fields.weight.label', type: 'number', section: CONDITION, rules: { min: 0.5, max: 200, unit: 'fields.templates.units.kg' } },
      { object: 'admission', key: 'height', label: 'fields.templates.fields.height.label', type: 'number', section: CONDITION, rules: { min: 30, max: 220, unit: 'fields.templates.units.cm', integer: true } },
      { object: 'admission', key: 'bsa', label: 'fields.templates.fields.bsa.label', type: 'computed', section: CONDITION, compute: { fn: 'bsa_m2', from: ['weight', 'height'] }, help: 'fields.templates.fields.bsa.help' },
      { object: 'admission', key: 'central_line', label: 'fields.templates.fields.central_line.label', type: 'boolean', section: CONDITION },
      { object: 'admission', key: 'line_date', label: 'fields.templates.fields.line_date.label', type: 'date', section: CONDITION, rules: { notFuture: true }, visibleWhen: { field: 'central_line', eq: true } },
    ],
    statuses: [
      ...BASE_STATUSES.map((s) => (s.key === 'treatment' || s.key === 'isolation' ? { ...s, next: [...(s.next ?? []), 'transferred_out'] } : s)),
      { key: 'transferred_out', label: 'fields.templates.statuses.transferred_out', tone: 'neutral', look: 'occupied', endsStay: true },
    ],
  },
]

const findTemplate = (key: string) => {
  const template = TEMPLATES.find((x) => x.key === key)
  if (!template) throw notFound({ message: t('fields.templates.notFound'), field: 'template' })
  return localized(template)
}

/** Every template's key, name and description, in the reader's language. */
export const templateSummaries = () => TEMPLATES.map((x) => ({ key: x.key, name: t(x.name), description: t(x.description) }))

/**
 * The templates on offer, in the reader's language.
 * @param query.full each in full (`templateDetail`), not only its key, name and description
 */
export function listTemplates(query: z.output<typeof templatesQuery>) {
  return query.full ? TEMPLATES.map((x) => templateDetail(x.key)) : templateSummaries()
}

/**
 * A template in full: every field and status it brings, as an agent or a manager would check before applying.
 * @throws AppError 404 `not_found` on the `template` field for an unknown key
 */
export function templateDetail(key: string) {
  const tpl = findTemplate(key)
  return {
    key: tpl.key, name: tpl.name, description: tpl.description,
    fields: tpl.fields.map((f) => ({
      object: f.object, key: f.key, label: f.label, type: f.type, section: f.section,
      required: Boolean(f.required), askOnAdmit: Boolean(f.askOnAdmit), personal: Boolean(f.personal),
      ...(f.options?.length ? { options: f.options.map((o) => o.label) } : {}),
      ...(f.visibleWhen ? { visibleWhen: f.visibleWhen } : {}), ...(f.requiredWhen ? { requiredWhen: f.requiredWhen } : {}),
    })),
    statuses: tpl.statuses.map((x) => ({ key: x.key, label: x.label, next: x.next ?? [], endsStay: Boolean(x.endsStay), initial: Boolean(x.initial) })),
  }
}

/** What applying a template would change on this ward: fields and statuses it adds, ones already here, and links it adds to existing statuses. */
export async function planTemplate(db: Db, key: string) {
  const template = findTemplate(key)
  const existing = new Set((await listFieldDefs(db)).map((d) => `${d.object}.${d.key}`))
  const have = await listStatuses(db)
  const missing = template.statuses.filter((s) => !have.some((h) => h.key === s.key))
  return {
    template,
    addFields: template.fields.filter((f) => !existing.has(`${f.object}.${f.key}`)),
    keptFields: template.fields.filter((f) => existing.has(`${f.object}.${f.key}`)),
    have,
    missing,
    links: template.statuses.filter((t) => have.some((h) => h.key === t.key)).map((s) => {
      const current = have.find((h) => h.key === s.key)!
      return { current, add: (s.next ?? []).filter((k) => missing.some((m) => m.key === k) && !current.next.includes(k)) }
    }).filter((l) => l.add.length),
  }
}

/** The plan in words and keys, for a dry run. */
function describePlan(plan: Awaited<ReturnType<typeof planTemplate>>) {
  return {
    dryRun: true as const,
    addsFields: plan.addFields.map((f) => ({ object: f.object, key: f.key, label: f.label, type: f.type })),
    alreadyHere: plan.keptFields.map((f) => `${f.object}.${f.key}`),
    addsStatuses: plan.missing.map((s) => ({ key: s.key, label: s.label, next: s.next ?? [] })),
    linksExisting: plan.links.map((l) => ({ status: l.current.key, addsNext: l.add })),
    message: t('fields.templates.dryRun', { fields: t('fields.templates.fieldCount', { count: plan.addFields.length }), statuses: t('fields.templates.statusCount', { count: plan.missing.length }) }),
  }
}

/**
 * Apply a template: adds what is missing, matched by key; `dryRun` only says what it would do.
 * The ward's existing initial status stays initial.
 * @returns `{ fields, statuses, message }`: how many were added
 * @throws AppError 404 `not_found` on the `template` field for an unknown key
 */
export async function applyTemplate(db: Db, user: Actor, input: z.output<typeof applyTemplateInput>, now = new Date()) {
  const key = input.template
  const plan = await planTemplate(db, key)
  if (input.dryRun) return describePlan(plan)
  let fields = 0
  for (const f of plan.addFields) {
    await createField(db, user, createFieldInput.parse(f), now)
    fields++
  }
  const { have, missing } = plan
  const hasInitial = have.some((s) => s.initial && !s.archived)
  // Create first without "next" (they may point at each other), then link them.
  for (const s of missing) await createStatus(db, user, statusInput.parse({ ...s, initial: s.initial && !hasInitial, next: [] }), now)
  for (const s of missing) {
    const created = (await listStatuses(db)).find((x) => x.key === s.key)!
    if (s.next?.length) await updateStatus(db, user, created.id, { next: s.next }, now)
  }
  // Existing statuses gain links to newly added ones when the template asks for it.
  for (const { current, add } of plan.links) {
    await updateStatus(db, user, current.id, { next: [...current.next, ...add] }, now)
  }
  await audit(db, { userId: user.id, action: 'apply_template', object: 'template', objectId: key, data: { fields, statuses: missing.length } }, now)
  return { fields, statuses: missing.length, message: fields + missing.length
    ? t('fields.templates.applied', { fields: t('fields.templates.fieldCount', { count: fields }), statuses: t('fields.templates.statusCount', { count: missing.length }) })
    : t('fields.templates.nothingNew') }
}
