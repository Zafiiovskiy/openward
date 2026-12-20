<script setup lang="ts">
import { z } from 'zod'
import { msg } from '#shared/zod'
import { validateFields } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'
import type { DetailItem } from '~/components/ui/Details.vue'

/**
 * One block of a record's page made of custom fields (and optionally some name columns):
 * reads as UiDetails, edits in place through UiEditableSection and useForm, validated by the
 * same field engine as the server. `save` gets only this block's values.
 */
export interface ColumnInput { key: string; label: string; value: string }

const { title, defs, values, context = {}, readonly = [], columns = [], canEdit = false, save } = defineProps<{
  title: string
  defs: FieldDef[]
  values: FieldValues
  /** The rest of the record, for conditions. */
  context?: FieldValues
  /** Built-in, read-only items shown first (bed, admitted on…). */
  readonly?: DetailItem[]
  /** Editable required text columns shown first (surname, first name). */
  columns?: ColumnInput[]
  canEdit?: boolean
  save: (body: { columns: Record<string, string>; fields: Record<string, unknown> }) => Promise<{ message: string }>
}>()
const toast = useToast()
const editing = ref(false)

const keys = computed(() => new Set(defs.filter((d) => d.type !== 'computed').map((d) => d.key)))
const initial = () => ({
  columns: Object.fromEntries(columns.map((c) => [c.key, c.value])),
  fields: Object.fromEntries([...keys.value].map((k) => [k, values[k] ?? null])) as Record<string, unknown>,
})
const schema = computed(() => z.object({
  columns: z.object(Object.fromEntries(columns.map((c) => [c.key, z.string().trim().min(1, msg('fields.validation.enter', { label: c.label.toLowerCase() })).max(60, msg('fields.validation.maxLength', { count: 60 }))]))),
  fields: z.record(z.string(), z.unknown()).superRefine((input, ctx) => {
    const { errors } = validateFields(defs, { ...context, ...values, ...input }, { only: keys.value, previous: values })
    for (const e of errors) ctx.addIssue({ code: 'custom', path: [e.field.slice('fields.'.length)], message: e.message })
  }),
}))
const form = useForm(schema.value, initial(), async (data) => {
  const result = await save({ columns: data.columns as Record<string, string>, fields: data.fields })
  toast.success(result.message)
  editing.value = false
})
const dirty = computed(() => JSON.stringify({ columns: form.values.columns, fields: form.values.fields }) !== JSON.stringify(initial()))
watch(editing, (on) => {
  if (!on) return
  Object.assign(form.values, initial())
  form.errors.value = {}
  form.formError.value = ''
})
const columnModel = (key: string) => computed({
  get: () => String((form.values.columns as Record<string, string>)[key] ?? ''),
  set: (v: string) => { (form.values.columns as Record<string, string>)[key] = v },
})
const columnModels = computed(() => columns.map((c) => ({ ...c, model: columnModel(c.key) })))
const fieldValues = computed({ get: () => form.values.fields as Record<string, unknown>, set: (v) => { form.values.fields = v } })
const editable = computed(() => canEdit && (columns.length > 0 || keys.value.size > 0))
</script>

<template>
  <UiEditableSection
    v-model:editing="editing"
    :title="title"
    :can-edit="editable"
    :pending="form.pending.value"
    :error="form.formError.value"
    :dirty="dirty"
    @submit="form.submit"
  >
    <FieldsView :defs="defs" :values="{ ...context, ...values }" :before="[...columns.map((c) => ({ label: c.label, value: c.value })), ...readonly]" />
    <template #edit>
      <div v-if="columns.length" class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <UiField v-for="c in columnModels" :key="c.key" v-slot="f" :label="c.label" :error="form.errors.value[`columns.${c.key}`]">
          <UiInput :id="f.id" v-model="c.model.value" :invalid="f.invalid" :aria-describedby="f.describedBy" />
        </UiField>
      </div>
      <FieldsForm v-model="fieldValues" :defs="defs" :errors="form.errors.value" :context="{ ...context, ...values }" />
      <slot name="note" />
    </template>
  </UiEditableSection>
</template>
