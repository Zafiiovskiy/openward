<script setup lang="ts">
import type { MessageKey } from '#shared/i18n'
import { reportFilter, type FilterOp, type ReportFilter } from '#shared/schemas/reports'
import type { ReportColumn } from '#shared/types/reports'

/** Add one filter: a field, a condition and a value in the field's own terms. */
const open = defineModel<boolean>('open', { required: true })
const { columns } = defineProps<{ columns: ReportColumn[] }>()
const emit = defineEmits<{ add: [filter: ReportFilter] }>()

const OPS: { value: FilterOp; label: MessageKey; needsValue: boolean }[] = [
  { value: 'eq', label: 'reports.opLabels.eq', needsValue: true },
  { value: 'neq', label: 'reports.opLabels.neq', needsValue: true },
  { value: 'in', label: 'reports.opLabels.in', needsValue: true },
  { value: 'notEmpty', label: 'reports.opLabels.notEmpty', needsValue: false },
  { value: 'empty', label: 'reports.opLabels.empty', needsValue: false },
]
const blank = () => ({ column: '', op: 'eq' as FilterOp, value: '' as string | string[] })
const form = useForm(reportFilter, blank(), async (data) => {
  emit('add', data)
  open.value = false
})
watch(open, (isOpen) => { if (isOpen) { Object.assign(form.values, blank()); form.errors.value = {} } })
const v = form.values as ReturnType<typeof blank>
const column = computed(() => columns.find((c) => c.key === v.column))
const ops = computed(() => OPS.filter((o) => o.value !== 'in' || column.value?.options))
const needsValue = computed(() => OPS.find((o) => o.value === v.op)?.needsValue ?? false)
watch(() => [v.column, v.op], () => { v.value = v.op === 'in' ? [] : '' })
const picked = (value: string) => computed({
  get: () => Array.isArray(v.value) && v.value.includes(value),
  set: (on: boolean) => { const now = Array.isArray(v.value) ? v.value : []; v.value = on ? [...now, value] : now.filter((x) => x !== value) },
})
const optionModels = computed(() => (column.value?.options ?? []).map((o) => ({ ...o, model: picked(o.value) })))
const text = computed({ get: () => (Array.isArray(v.value) ? '' : v.value), set: (s: string) => { v.value = s } })
const columnOptions = computed(() => [{ value: '', label: t('reports.filter.chooseField') }, ...columns.map((c) => ({ value: c.key, label: `${c.group}: ${c.label}` }))])
</script>

<template>
  <UiFormDialog v-model:open="open" :title="t('reports.filter.title')" size="md" :submit-label="t('reports.filter.submit')" :error="form.formError.value" @submit="form.submit">
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)]">
      <UiField v-slot="f" :label="t('reports.filter.field')" :error="form.errors.value['column']">
        <UiSelect :id="f.id" v-model="v.column" :options="columnOptions" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="t('reports.filter.condition')">
        <UiSelect :id="f.id" v-model="v.op" :options="ops.map((o) => ({ value: o.value, label: t(o.label) }))" :aria-describedby="f.describedBy" />
      </UiField>
    </div>
    <template v-if="v.column && needsValue">
      <fieldset v-if="v.op === 'in'" class="grid gap-x-4 sm:grid-cols-2">
        <legend class="mb-1 text-sm font-medium">{{ t('reports.filter.value') }}</legend>
        <UiCheckbox v-for="o in optionModels" :key="o.value" v-model="o.model.value" :label="o.label" />
      </fieldset>
      <UiField v-else v-slot="f" :label="t('reports.filter.value')" :error="form.errors.value['value']">
        <UiSelect v-if="column?.options" :id="f.id" v-model="text" :options="[{ value: '', label: t('reports.filter.choose') }, ...column.options]" :aria-describedby="f.describedBy" />
        <UiInput v-else :id="f.id" v-model="text" :aria-describedby="f.describedBy" />
      </UiField>
    </template>
  </UiFormDialog>
</template>
