<script setup lang="ts">
import { z } from 'zod'
import { COMPUTE_FNS, COMPUTE_LABEL, FIELD_OBJECT_LABEL, FIELD_TYPES, FIELD_TYPE_LABEL, type Condition, type FieldDef, type FieldObject, type FieldType } from '#shared/fields/types'
import { createFieldInput } from '#shared/schemas/fields'
import { keyFromLabel } from '#shared/utils/translit'
import { ROLE_LABEL, ROLES, type Role } from '#shared/permissions'

/**
 * Add or change one custom field. Key and type are fixed once the field exists (data depends
 * on them); everything else can change, and removed options are archived on the server.
 */
const open = defineModel<boolean>('open', { required: true })
const { object, field = null, siblings } = defineProps<{ object: FieldObject; field?: FieldDef | null; siblings: FieldDef[] }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()

type Mode = 'no' | 'always' | 'when'
const blank = () => ({
  label: '', key: '', type: 'text' as FieldType, help: '', section: '', optionsText: '',
  requiredMode: 'no' as Mode, requiredWhen: null as Condition | null, visibleMode: 'always' as Mode, visibleWhen: null as Condition | null,
  unit: '', min: '', max: '', integer: false, notFuture: false, computeFn: 'age_years' as (typeof COMPUTE_FNS)[number], computeFrom: ['', ''] as string[],
  showInList: false, askOnAdmit: false, personal: false, roles: [] as Role[],
})
type Values = ReturnType<typeof blank>

const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')))
function toBody(v: Values) {
  const choice = v.type === 'select' || v.type === 'multiselect'
  const lines = v.optionsText.split('\n').map((l) => l.trim()).filter(Boolean)
  return {
    object, key: v.key, label: v.label, help: v.help || null, type: v.type, section: v.section,
    options: choice ? lines.map((label) => ({ value: field?.options.find((o) => o.label === label)?.value, label })) : [],
    rules: {
      ...(v.type === 'number' ? { min: num(v.min), max: num(v.max), integer: v.integer || undefined, unit: v.unit || undefined } : {}),
      ...(v.type === 'date' && v.notFuture ? { notFuture: true } : {}),
      ...(v.type === 'staff' && v.roles.length ? { roles: v.roles } : {}),
    },
    required: v.requiredMode === 'always', requiredWhen: v.requiredMode === 'when' ? v.requiredWhen : null,
    visibleWhen: v.visibleMode === 'when' ? v.visibleWhen : null,
    compute: v.type === 'computed' ? { fn: v.computeFn, from: v.computeFrom.slice(0, v.computeFn === 'bsa_m2' ? 2 : 1) } : null,
    showInList: v.showInList, askOnAdmit: v.askOnAdmit, personal: v.personal,
  }
}
const PATHS: Record<string, string> = { options: 'optionsText', 'rules.min': 'min', 'rules.max': 'max', compute: 'computeFrom', requiredWhen: 'requiredWhen', visibleWhen: 'visibleWhen' }
const schema = z.object({}).passthrough().superRefine((raw, ctx) => {
  const v = raw as unknown as Values
  if ((v.type === 'select' || v.type === 'multiselect') && !v.optionsText.trim()) ctx.addIssue({ code: 'custom', path: ['optionsText'], message: 'Додайте хоча б один варіант' })
  if (v.requiredMode === 'when' && !v.requiredWhen) ctx.addIssue({ code: 'custom', path: ['requiredWhen'], message: 'Оберіть умову' })
  if (v.visibleMode === 'when' && !v.visibleWhen) ctx.addIssue({ code: 'custom', path: ['visibleWhen'], message: 'Оберіть умову' })
  const result = createFieldInput.safeParse(toBody(v))
  if (!result.success) for (const i of result.error.issues) ctx.addIssue({ code: 'custom', path: [PATHS[i.path.join('.')] ?? String(i.path[0])], message: i.message })
})

const { values, errors, formError, pending, submit } = useForm(schema, blank() as Record<string, unknown>, async () => {
  const body = toBody(values as unknown as Values)
  const result = field
    ? await $fetch<{ message: string }>(`/api/fields/${field.id}`, { method: 'PATCH', body })
    : await $fetch<{ message: string }>('/api/fields', { method: 'POST', body })
  toast.success(result.message)
  open.value = false
  emit('saved')
})
const v = values as unknown as Values
let keyTouched = false

watch(open, (isOpen) => {
  if (!isOpen) return
  keyTouched = Boolean(field)
  Object.assign(values, blank(), field
    ? {
        label: field.label, key: field.key, type: field.type, help: field.help ?? '', section: field.section,
        optionsText: field.options.filter((o) => !o.archived).map((o) => o.label).join('\n'),
        requiredMode: field.required ? 'always' : field.requiredWhen ? 'when' : 'no', requiredWhen: field.requiredWhen,
        visibleMode: field.visibleWhen ? 'when' : 'always', visibleWhen: field.visibleWhen,
        unit: field.rules.unit ?? '', min: field.rules.min?.toString() ?? '', max: field.rules.max?.toString() ?? '', integer: Boolean(field.rules.integer),
        notFuture: Boolean(field.rules.notFuture), computeFn: field.compute?.fn ?? 'age_years', computeFrom: [...(field.compute?.from ?? []), '', ''].slice(0, 2),
        showInList: field.showInList, askOnAdmit: field.askOnAdmit, personal: field.personal, roles: [...(field.rules.roles ?? [])],
      }
    : { section: siblings.find((s) => !s.archived)?.section ?? (object === 'admission' ? 'Перебування' : 'Основні дані') })
  errors.value = {}
  formError.value = ''
})
watch(() => v.label, (label) => { if (!keyTouched) v.key = keyFromLabel(label) })

const others = computed(() => siblings.filter((s) => !s.archived && s.id !== field?.id && s.type !== 'computed'))
const sectionsList = computed(() => [...new Set(siblings.map((s) => s.section))])
const typeOptions = FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_LABEL[t] }))
const modeOptions = (always: string) => [{ value: 'no', label: 'Ні' }, { value: 'always', label: always }, { value: 'when', label: 'За умови' }]
const bool = (key: 'integer' | 'notFuture' | 'showInList' | 'askOnAdmit' | 'personal') => computed({ get: () => v[key], set: (x: boolean) => { v[key] = x } })
const toggleRole = (role: Role, on: boolean) => { v.roles = on ? [...new Set([...v.roles, role])] : v.roles.filter((r) => r !== role) }
const flags = { integer: bool('integer'), notFuture: bool('notFuture'), showInList: bool('showInList'), askOnAdmit: bool('askOnAdmit'), personal: bool('personal') }
const cond = (key: 'requiredWhen' | 'visibleWhen') => computed({ get: () => v[key], set: (c: Condition | null) => { v[key] = c } })
const requiredWhen = cond('requiredWhen')
const visibleWhen = cond('visibleWhen')
const fromOptions = computed(() => [{ value: '', label: 'Оберіть поле' }, ...others.value
  .filter((s) => (v.computeFn === 'bsa_m2' ? s.type === 'number' : s.type === 'date')).map((s) => ({ value: s.key, label: s.label }))])
const fromModel = (i: number) => computed({ get: () => v.computeFrom[i] ?? '', set: (x: string) => { v.computeFrom = v.computeFrom.map((y, j) => (j === i ? x : y)) } })
const from0 = fromModel(0)
const from1 = fromModel(1)
const listId = useId()
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="field ? `Поле: ${field.label}` : 'Нове поле'"
    :description="FIELD_OBJECT_LABEL[object]"
    size="lg"
    :submit-label="field ? 'Зберегти' : 'Додати поле'"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="f" label="Назва" :error="errors['label']">
        <UiInput :id="f.id" v-model="v.label" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Ключ" :error="errors['key']" :help="field ? 'Ключ не змінюється.' : 'Для API та звітів. Після створення не змінюється.'">
        <UiInput :id="f.id" v-model="v.key" :readonly="Boolean(field)" autocapitalize="none" :invalid="f.invalid" :aria-describedby="f.describedBy" @input="keyTouched = true" />
      </UiField>
      <UiField v-slot="f" label="Тип" :error="errors['type']" :help="field ? 'Тип не змінюється. Щоб змінити, створіть нове поле й архівуйте це.' : undefined">
        <UiSelect :id="f.id" v-model="v.type" :options="typeOptions" :disabled="Boolean(field)" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Розділ" :error="errors['section']" help="Блок на сторінці пацієнта, наприклад «Лікування»">
        <UiInput :id="f.id" v-model="v.section" :list="listId" :invalid="f.invalid" :aria-describedby="f.describedBy" />
        <datalist :id="listId"><option v-for="s in sectionsList" :key="s" :value="s" /></datalist>
      </UiField>
    </div>

    <UiField v-if="v.type === 'select' || v.type === 'multiselect'" v-slot="f" label="Варіанти" :error="errors['optionsText']" help="Кожен з нового рядка. Прибраний варіант архівується, а збережені значення залишаються.">
      <UiTextarea :id="f.id" v-model="v.optionsText" :rows="5" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>

    <fieldset v-if="v.type === 'staff'" class="flex min-w-0 flex-col gap-1">
      <legend class="mb-1 text-sm font-semibold">Кого пропонувати</legend>
      <UiCheckbox v-for="r in ROLES" :key="r" :model-value="v.roles.includes(r)" :label="ROLE_LABEL[r]" @update:model-value="(on: boolean) => toggleRole(r, on)" />
      <p class="text-[13px] leading-[18px] text-muted">Нікого не позначено — пропонуються всі. Хто пішов або змінив роль, лишається у збережених записах.</p>
    </fieldset>

    <div v-if="v.type === 'number'" class="grid gap-x-4 gap-y-5 sm:grid-cols-3">
      <UiField v-slot="f" label="Одиниця" optional :error="errors['unit']"><UiInput :id="f.id" v-model="v.unit" placeholder="кг" :aria-describedby="f.describedBy" /></UiField>
      <UiField v-slot="f" label="Не менше" optional :error="errors['min']"><UiInput :id="f.id" v-model="v.min" inputmode="decimal" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
      <UiField v-slot="f" label="Не більше" optional :error="errors['max']"><UiInput :id="f.id" v-model="v.max" inputmode="decimal" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
      <UiCheckbox v-model="flags.integer.value" label="Тільки цілі числа" class="sm:col-span-3" />
    </div>
    <UiCheckbox v-if="v.type === 'date'" v-model="flags.notFuture.value" label="Не пізніше сьогодні" />

    <div v-if="v.type === 'computed'" class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="f" label="Як обчислювати" class="sm:col-span-2">
        <UiSelect :id="f.id" v-model="v.computeFn" :options="COMPUTE_FNS.map((fn) => ({ value: fn, label: COMPUTE_LABEL[fn] }))" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="v.computeFn === 'bsa_m2' ? 'Вага, кг' : 'Дата'" :error="errors['computeFrom']">
        <UiSelect :id="f.id" v-model="from0" :options="fromOptions" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-if="v.computeFn === 'bsa_m2'" v-slot="f" label="Зріст, см">
        <UiSelect :id="f.id" v-model="from1" :options="fromOptions" :aria-describedby="f.describedBy" />
      </UiField>
    </div>

    <UiField v-slot="f" label="Підказка" optional :error="errors['help']">
      <UiInput :id="f.id" v-model="v.help" :aria-describedby="f.describedBy" />
    </UiField>

    <template v-if="v.type !== 'computed'">
      <UiField v-slot="f" label="Обов’язкове" :error="errors['requiredWhen']">
        <UiSegmented :id="f.id" v-model="v.requiredMode" label="Обов’язкове" :options="modeOptions('Завжди')" />
      </UiField>
      <SettingsConditionEditor v-if="v.requiredMode === 'when'" v-model="requiredWhen" :defs="others" label="Обов’язкове, коли" />
    </template>
    <UiField v-slot="f" label="Показувати" :error="errors['visibleWhen']">
      <UiSegmented :id="f.id" v-model="v.visibleMode" label="Показувати" :options="[{ value: 'always', label: 'Завжди' }, { value: 'when', label: 'За умови' }]" />
    </UiField>
    <SettingsConditionEditor v-if="v.visibleMode === 'when'" v-model="visibleWhen" :defs="others" label="Показувати, коли" />

    <div class="flex flex-col border-t border-line pt-3">
      <UiCheckbox v-if="object !== 'drug'" v-model="flags.askOnAdmit.value" label="Питати під час прийняття" help="Обов’язкові поля питаються завжди." />
      <UiCheckbox v-model="flags.showInList.value" :label="object === 'drug' ? 'Показувати під назвою препарату' : 'Показувати в списку пацієнтів'" />
      <UiCheckbox v-if="object !== 'drug'" v-model="flags.personal.value" label="Особисті дані" help="Не передаються ключам для ШІ-інструментів і не пишуться в журнали подій." />
    </div>
  </UiFormDialog>
</template>
