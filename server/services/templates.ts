import type { Actor } from './audit'
import type { CreateFieldInput } from '#shared/schemas/fields'
import { createFieldInput, statusInput } from '#shared/schemas/fields'
import type { z } from 'zod'
import type { Db } from '../db/client'
import { audit } from './audit'
import { pluralUk } from '#shared/utils/plural'
import { AppError } from './errors'
import { createField, listFieldDefs } from './fields'
import { createStatus, listStatuses, updateStatus } from './statuses'

/**
 * Ready-made setups a clinic applies once (at first setup or from Settings) and then adjusts.
 * Applying adds only what is missing, matched by key, so it is safe to apply twice.
 * Templates are data: a new specialty is a new entry here, not new code.
 */
export interface ClinicTemplate {
  key: string
  name: string
  description: string
  fields: CreateFieldInput[]
  statuses: z.input<typeof statusInput>[]
}

const BASE_FIELDS: CreateFieldInput[] = [
  { object: 'patient', key: 'patronymic', label: 'По батькові', type: 'text', section: 'Основні дані', askOnAdmit: true, personal: true },
  { object: 'patient', key: 'birth_date', label: 'Дата народження', type: 'date', section: 'Основні дані', rules: { notFuture: true }, askOnAdmit: true, personal: true },
  { object: 'patient', key: 'age', label: 'Вік', type: 'computed', section: 'Основні дані', compute: { fn: 'age_years', from: ['birth_date'] }, showInList: true },
  { object: 'admission', key: 'planned_discharge', label: 'Планова виписка', type: 'date', section: 'Перебування' },
  { object: 'drug', key: 'detail', label: 'Дозування і форма', type: 'text', section: 'Основні дані', help: 'Наприклад, 8 мг/4 мл, ампула', showInList: true },
]

const BASE_STATUSES: ClinicTemplate['statuses'] = [
  { key: 'treatment', label: 'На лікуванні', tone: 'neutral', look: 'occupied', initial: true, next: ['isolation', 'leaving', 'discharged'] },
  { key: 'isolation', label: 'Ізоляція', tone: 'marigold', look: 'isolation', next: ['treatment', 'leaving', 'discharged'] },
  { key: 'leaving', label: 'Виписка сьогодні', tone: 'ballpoint', look: 'leaving', next: ['treatment', 'discharged'] },
  { key: 'discharged', label: 'Виписано', tone: 'neutral', look: 'occupied', endsStay: true },
]

const ACUTE_LEUKEMIA = { field: 'diagnosis', in: ['all', 'aml'] }

export const TEMPLATES: ClinicTemplate[] = [
  {
    key: 'base',
    name: 'Базове відділення',
    description: 'По батькові, дата народження і вік, планова виписка, дозування препаратів; статуси від прийняття до виписки.',
    fields: BASE_FIELDS,
    statuses: BASE_STATUSES,
  },
  {
    key: 'peds_onco',
    name: 'Дитяча онкогематологія',
    description: 'Усе з базового, плюс діагноз і протокол, блок, вага, зріст і площа тіла, катетер, алергії, контакти батьків.',
    fields: [
      ...BASE_FIELDS,
      { object: 'patient', key: 'allergies', label: 'Алергії', type: 'text', section: 'Основні дані', help: 'Напишіть «немає», якщо алергій немає' },
      { object: 'patient', key: 'mother', label: 'Мама', type: 'text', section: 'Контакти батьків', help: 'Ім’я та телефон', personal: true },
      { object: 'patient', key: 'father', label: 'Тато', type: 'text', section: 'Контакти батьків', help: 'Ім’я та телефон', personal: true },
      { object: 'patient', key: 'with_child', label: 'Перебуває з дитиною', type: 'select', section: 'Контакти батьків', options: [{ value: 'mother', label: 'мама' }, { value: 'father', label: 'тато' }, { value: 'other', label: 'інший родич' }, { value: 'none', label: 'ніхто' }] },
      { object: 'admission', key: 'diagnosis', label: 'Діагноз', type: 'select', section: 'Лікування', required: true, askOnAdmit: true, showInList: true, options: [
        { value: 'all', label: 'ГЛЛ, гострий лімфобластний лейкоз' }, { value: 'aml', label: 'ГМЛ, гострий мієлоїдний лейкоз' },
        { value: 'hodgkin', label: 'Лімфома Ходжкіна' }, { value: 'nbl', label: 'Нейробластома' }, { value: 'other', label: 'Інше' },
      ] },
      { object: 'admission', key: 'protocol', label: 'Протокол', type: 'select', section: 'Лікування', visibleWhen: ACUTE_LEUKEMIA, requiredWhen: ACUTE_LEUKEMIA, options: [
        { value: 'all_ic_bfm_2009', label: 'ALL IC-BFM 2009' }, { value: 'aml_bfm_2019', label: 'AML-BFM 2019' }, { value: 'other', label: 'Інший' },
      ] },
      { object: 'admission', key: 'block', label: 'Блок', type: 'text', section: 'Лікування', help: 'Наприклад, індукція' },
      { object: 'admission', key: 'block_day', label: 'День блоку', type: 'number', section: 'Лікування', rules: { integer: true, min: 1, max: 365 } },
      { object: 'admission', key: 'risk_group', label: 'Група ризику', type: 'select', section: 'Лікування', options: [{ value: 'standard', label: 'стандартна' }, { value: 'medium', label: 'середня' }, { value: 'high', label: 'висока' }] },
      { object: 'admission', key: 'weight', label: 'Вага', type: 'number', section: 'Стан', rules: { min: 0.5, max: 200, unit: 'кг' } },
      { object: 'admission', key: 'height', label: 'Зріст', type: 'number', section: 'Стан', rules: { min: 30, max: 220, unit: 'см', integer: true } },
      { object: 'admission', key: 'bsa', label: 'Площа тіла', type: 'computed', section: 'Стан', compute: { fn: 'bsa_m2', from: ['weight', 'height'] }, help: 'Рахується з ваги та зросту' },
      { object: 'admission', key: 'central_line', label: 'Центральний катетер', type: 'boolean', section: 'Стан' },
      { object: 'admission', key: 'line_date', label: 'Дата встановлення катетера', type: 'date', section: 'Стан', rules: { notFuture: true }, visibleWhen: { field: 'central_line', eq: true } },
    ],
    statuses: [
      ...BASE_STATUSES.map((s) => (s.key === 'treatment' || s.key === 'isolation' ? { ...s, next: [...(s.next ?? []), 'transferred_out'] } : s)),
      { key: 'transferred_out', label: 'Переведено в інший заклад', tone: 'neutral', look: 'occupied', endsStay: true },
    ],
  },
]

export const templateSummaries = () => TEMPLATES.map(({ key, name, description }) => ({ key, name, description }))

/** Add the template's missing fields and statuses. Returns how many were added. */
export async function applyTemplate(db: Db, user: Actor, key: string) {
  const template = TEMPLATES.find((t) => t.key === key)
  if (!template) throw new AppError(404, 'not_found', 'Такого шаблону немає.', 'template')
  const existing = new Set((await listFieldDefs(db)).map((d) => `${d.object}.${d.key}`))
  let fields = 0
  for (const f of template.fields) {
    if (existing.has(`${f.object}.${f.key}`)) continue
    await createField(db, user, createFieldInput.parse(f))
    fields++
  }
  const have = await listStatuses(db)
  const hasInitial = have.some((s) => s.initial && !s.archived)
  const missing = template.statuses.filter((s) => !have.some((h) => h.key === s.key))
  // Create first without "next" (they may point at each other), then link them.
  for (const s of missing) await createStatus(db, user, statusInput.parse({ ...s, initial: s.initial && !hasInitial, next: [] }))
  for (const s of missing) {
    const created = (await listStatuses(db)).find((x) => x.key === s.key)!
    if (s.next?.length) await updateStatus(db, user, created.id, { label: created.label, tone: created.tone, look: created.look, endsStay: created.endsStay, initial: created.initial, next: s.next })
  }
  // Existing statuses gain links to newly added ones when the template asks for it.
  for (const s of template.statuses.filter((t) => have.some((h) => h.key === t.key))) {
    const current = have.find((h) => h.key === s.key)!
    const add = (s.next ?? []).filter((k) => missing.some((m) => m.key === k) && !current.next.includes(k))
    if (add.length) await updateStatus(db, user, current.id, { label: current.label, tone: current.tone, look: current.look, endsStay: current.endsStay, initial: current.initial, next: [...current.next, ...add] })
  }
  await audit(db, { userId: user.id, action: 'apply_template', object: 'template', objectId: key, data: { fields, statuses: missing.length } })
  return { fields, statuses: missing.length, message: fields + missing.length
    ? `Шаблон застосовано: додано ${fields} ${pluralUk(fields, ['поле', 'поля', 'полів'])} і ${missing.length} ${pluralUk(missing.length, ['статус', 'статуси', 'статусів'])}`
    : 'Усе з цього шаблону вже налаштовано' }
}
