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
  if ((v.type === 'select' || v.type === 'multiselect') && !v.optionsText.trim()) ctx.addIssue({ code: 'custom', path: ['optionsText'], message: t('fields.validation.optionRequired') })
  if (v.requiredMode === 'when' && !v.requiredWhen) ctx.addIssue({ code: 'custom', path: ['requiredWhen'], message: t('fields.validation.conditionRequired') })
  if (v.visibleMode === 'when' && !v.visibleWhen) ctx.addIssue({ code: 'custom', path: ['visibleWhen'], message: t('fields.validation.conditionRequired') })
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
    : { section: siblings.find((s) => !s.archived)?.section ?? t(object === 'admission' ? 'fields.templates.sections.stay' : 'fields.templates.sections.main') })
  errors.value = {}
  formError.value = ''
})
watch(() => v.label, (label) => { if (!keyTouched) v.key = keyFromLabel(label) })

const others = computed(() => siblings.filter((s) => !s.archived && s.id !== field?.id && s.type !== 'computed'))
const sectionsList = computed(() => [...new Set(siblings.map((s) => s.section))])
const typeOptions = computed(() => FIELD_TYPES.map((type) => ({ value: type, label: t(FIELD_TYPE_LABEL[type]) })))
const computeOptions = computed(() => COMPUTE_FNS.map((fn) => ({ value: fn, label: t(COMPUTE_LABEL[fn]) })))
const requiredModes = computed(() => [{ value: 'no', label: t('common.no') }, { value: 'always', label: t('fields.editor.always') }, { value: 'when', label: t('fields.editor.onCondition') }])
const visibleModes = computed(() => [{ value: 'always', label: t('fields.editor.always') }, { value: 'when', label: t('fields.editor.onCondition') }])
const bool = (key: 'integer' | 'notFuture' | 'showInList' | 'askOnAdmit' | 'personal') => computed({ get: () => v[key], set: (x: boolean) => { v[key] = x } })
const toggleRole = (role: Role, on: boolean) => { v.roles = on ? [...new Set([...v.roles, role])] : v.roles.filter((r) => r !== role) }
const flags = { integer: bool('integer'), notFuture: bool('notFuture'), showInList: bool('showInList'), askOnAdmit: bool('askOnAdmit'), personal: bool('personal') }
const cond = (key: 'requiredWhen' | 'visibleWhen') => computed({ get: () => v[key], set: (c: Condition | null) => { v[key] = c } })
const requiredWhen = cond('requiredWhen')
const visibleWhen = cond('visibleWhen')
const fromOptions = computed(() => [{ value: '', label: t('fields.editor.chooseField') }, ...others.value
  .filter((s) => (v.computeFn === 'bsa_m2' ? s.type === 'number' : s.type === 'date')).map((s) => ({ value: s.key, label: s.label }))])
const fromModel = (i: number) => computed({ get: () => v.computeFrom[i] ?? '', set: (x: string) => { v.computeFrom = v.computeFrom.map((y, j) => (j === i ? x : y)) } })
const from0 = fromModel(0)
const from1 = fromModel(1)
const listId = useId()
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="field ? t('fields.editor.titleEdit', { label: field.label }) : t('fields.editor.titleNew')"
    :description="t(FIELD_OBJECT_LABEL[object])"
    size="lg"
    :submit-label="field ? t('common.save') : t('fields.page.add')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <UiFormSection :title="t('fields.editor.parts.field')" :description="t('fields.editor.parts.fieldText')">
      <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <UiField v-slot="f" :label="t('common.name')" :error="errors['label']">
          <UiInput :id="f.id" v-model="v.label" :invalid="f.invalid" :aria-describedby="f.describedBy" />
        </UiField>
        <UiField v-slot="f" :label="t('fields.editor.section')" :error="errors['section']" :help="t('fields.editor.sectionHelp')">
          <UiInput :id="f.id" v-model="v.section" :list="listId" :invalid="f.invalid" :aria-describedby="f.describedBy" />
          <datalist :id="listId"><option v-for="s in sectionsList" :key="s" :value="s" /></datalist>
        </UiField>
        <template v-if="!field">
          <UiField v-slot="f" :label="t('common.type')" :error="errors['type']">
            <UiSelect :id="f.id" v-model="v.type" :options="typeOptions" :aria-describedby="f.describedBy" />
          </UiField>
          <UiField v-slot="f" :label="t('fields.editor.key')" :error="errors['key']" :help="t('fields.editor.keyNew')">
            <UiInput :id="f.id" v-model="v.key" autocapitalize="none" :invalid="f.invalid" :aria-describedby="f.describedBy" @input="keyTouched = true" />
          </UiField>
        </template>
      </div>
      <p v-if="field" class="text-[15px] leading-[21px] text-muted">
        <UiMessage :text="t('fields.editor.fixed')">
          <template #type><span class="font-medium text-ink">{{ t(FIELD_TYPE_LABEL[field.type]) }}</span></template>
          <template #key><code class="rounded bg-sheet px-1.5 py-0.5 text-[14px] text-ink">{{ field.key }}</code></template>
        </UiMessage>
      </p>
      <UiField v-slot="f" :label="t('fields.editor.help')" optional :error="errors['help']" :help="t('fields.editor.helpHelp')">
        <UiInput :id="f.id" v-model="v.help" :aria-describedby="f.describedBy" />
      </UiField>
    </UiFormSection>

    <UiFormSection v-if="v.type === 'select' || v.type === 'multiselect'" :title="t('fields.editor.parts.options')" :description="t('fields.editor.optionsHelp')">
      <UiField v-slot="f" :label="t('fields.editor.optionsLabel')" :error="errors['optionsText']">
        <UiTextarea :id="f.id" v-model="v.optionsText" :rows="5" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
    </UiFormSection>

    <UiFormSection v-if="v.type === 'staff'" :title="t('fields.editor.whoToOffer')" :description="t('fields.editor.whoToOfferHelp')">
      <fieldset class="flex min-w-0 flex-col gap-1">
        <legend class="sr-only">{{ t('fields.editor.whoToOffer') }}</legend>
        <UiCheckbox v-for="r in ROLES" :key="r" :model-value="v.roles.includes(r)" :label="t(ROLE_LABEL[r])" @update:model-value="(on: boolean) => toggleRole(r, on)" />
      </fieldset>
    </UiFormSection>

    <UiFormSection v-if="v.type === 'number'" :title="t('fields.editor.parts.number')" :description="t('fields.editor.parts.numberText')">
      <div class="grid gap-x-4 gap-y-5 sm:grid-cols-3">
        <UiField v-slot="f" :label="t('fields.editor.unit')" optional :error="errors['unit']"><UiInput :id="f.id" v-model="v.unit" :placeholder="t('fields.editor.unitPlaceholder')" :aria-describedby="f.describedBy" /></UiField>
        <UiField v-slot="f" :label="t('fields.editor.min')" optional :error="errors['min']"><UiInput :id="f.id" v-model="v.min" inputmode="decimal" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
        <UiField v-slot="f" :label="t('fields.editor.max')" optional :error="errors['max']"><UiInput :id="f.id" v-model="v.max" inputmode="decimal" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
      </div>
      <UiCheckbox v-model="flags.integer.value" :label="t('fields.editor.integer')" />
    </UiFormSection>

    <UiFormSection v-if="v.type === 'date'" :title="t('fields.editor.parts.date')">
      <UiCheckbox v-model="flags.notFuture.value" :label="t('fields.editor.notFuture')" />
    </UiFormSection>

    <UiFormSection v-if="v.type === 'computed'" :title="t('fields.editor.parts.computed')" :description="t('fields.editor.parts.computedText')">
      <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <UiField v-slot="f" :label="t('fields.editor.computeHow')" class="sm:col-span-2">
          <UiSelect :id="f.id" v-model="v.computeFn" :options="computeOptions" :aria-describedby="f.describedBy" />
        </UiField>
        <UiField v-slot="f" :label="t(v.computeFn === 'bsa_m2' ? 'fields.editor.weightKg' : 'common.date')" :error="errors['computeFrom']">
          <UiSelect :id="f.id" v-model="from0" :options="fromOptions" :aria-describedby="f.describedBy" />
        </UiField>
        <UiField v-if="v.computeFn === 'bsa_m2'" v-slot="f" :label="t('fields.editor.heightCm')">
          <UiSelect :id="f.id" v-model="from1" :options="fromOptions" :aria-describedby="f.describedBy" />
        </UiField>
      </div>
    </UiFormSection>

    <UiFormSection :title="t('fields.editor.parts.rules')" :description="t(v.type === 'computed' ? 'fields.editor.parts.rulesComputed' : 'fields.editor.parts.rulesText')">
      <UiField v-slot="f" :label="t('fields.editor.visible')" :error="errors['visibleWhen']">
        <UiSegmented :id="f.id" v-model="v.visibleMode" :label="t('fields.editor.visible')" :options="visibleModes" />
      </UiField>
      <SettingsConditionEditor v-if="v.visibleMode === 'when'" v-model="visibleWhen" :defs="others" :label="t('fields.editor.visibleWhen')" />
      <template v-if="v.type !== 'computed'">
        <UiField v-slot="f" :label="t('common.required')" :error="errors['requiredWhen']">
          <UiSegmented :id="f.id" v-model="v.requiredMode" :label="t('common.required')" :options="requiredModes" />
        </UiField>
        <SettingsConditionEditor v-if="v.requiredMode === 'when'" v-model="requiredWhen" :defs="others" :label="t('fields.editor.requiredWhen')" />
        <UiCheckbox v-if="object !== 'drug'" v-model="flags.askOnAdmit.value" :label="t('fields.editor.askOnAdmit')" :help="t('fields.editor.askOnAdmitHelp')" />
      </template>
    </UiFormSection>

    <UiFormSection :title="t('fields.editor.parts.display')">
      <div class="flex flex-col">
        <UiCheckbox v-model="flags.showInList.value" :label="t(object === 'drug' ? 'fields.editor.showUnderDrug' : 'fields.editor.showInList')" />
        <UiCheckbox v-if="object !== 'drug'" v-model="flags.personal.value" :label="t('fields.editor.personal')" :help="t('fields.editor.personalHelp')" />
      </div>
    </UiFormSection>
  </UiFormDialog>
</template>
