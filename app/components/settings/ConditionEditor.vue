<script setup lang="ts">
import type { MessageKey } from '#shared/i18n'
import { normalizeCondition } from '#shared/fields/engine'
import { isChoice, type Condition, type ConditionLeaf, type ConditionOp, type FieldDef } from '#shared/fields/types'

/**
 * Pick one simple condition: "<field> <is one of / is filled / …> <value>". Covers what
 * clinics need day to day; richer conditions (all/any) can still be set through the API.
 */
const model = defineModel<Condition | null>({ required: true })
const { defs, label } = defineProps<{ defs: FieldDef[]; label: string }>()

/** The operators this editor writes: a part of CONDITION_OPS. */
const EDITOR_OPS = ['in', 'notIn', 'eq', 'gt', 'lt', 'notEmpty', 'empty'] as const satisfies readonly ConditionOp[]
type Op = (typeof EDITOR_OPS)[number]
// A condition saved through the API ("equals x" on a choice) is shown in the form this editor writes ("one of [x]").
const leaf = computed<ConditionLeaf | null>(() => {
  const cond = model.value && normalizeCondition(model.value, defs)
  return cond && 'field' in cond ? cond : null
})
const def = computed(() => defs.find((d) => d.key === leaf.value?.field))
const op = computed<Op>(() => EDITOR_OPS.find((o) => leaf.value && leaf.value[o] !== undefined) ?? 'notEmpty')

const OPS: Record<string, { value: Op; label: MessageKey }[]> = {
  select: [{ value: 'in', label: 'fields.conditionEditor.ops.in' }, { value: 'notIn', label: 'fields.conditionEditor.ops.notIn' }, { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' }],
  boolean: [{ value: 'eq', label: 'fields.conditionEditor.ops.eq' }],
  number: [{ value: 'eq', label: 'fields.conditionEditor.ops.equals' }, { value: 'gt', label: 'fields.conditionEditor.ops.gt' }, { value: 'lt', label: 'fields.conditionEditor.ops.lt' }, { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' }],
  text: [{ value: 'eq', label: 'fields.conditionEditor.ops.eq' }, { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' }],
}
const opsFor = (d?: FieldDef) => OPS[d && isChoice(d.type) ? 'select' : d?.type === 'date' ? 'number' : d?.type === 'longtext' ? 'text' : d?.type ?? 'text'] ?? OPS['text']!
/** The operators for a field, in the reader's words. */
const opOptions = (d?: FieldDef) => opsFor(d).map((o) => ({ value: o.value, label: t(o.label) }))

function set(field: string, nextOp: Op, value?: unknown) {
  const d = defs.find((x) => x.key === field)
  if (!d) { model.value = null; return }
  const v = nextOp === 'notEmpty' || nextOp === 'empty'
    ? true
    : nextOp === 'in' || nextOp === 'notIn'
      ? (Array.isArray(value) ? value : [])
      : d.type === 'boolean'
        ? value !== false
        : d.type === 'number' ? Number(String(value ?? 0).replace(',', '.')) || 0 : String(value ?? '')
  model.value = { field, [nextOp]: v } as ConditionLeaf
}

const fieldModel = computed({
  get: () => leaf.value?.field ?? '',
  set: (f: string) => { const d = defs.find((x) => x.key === f); set(f, d ? opsFor(d)[0]!.value : 'notEmpty', d?.type === 'boolean' ? true : undefined) },
})
const opModel = computed({ get: () => op.value as string, set: (o: string) => set(leaf.value!.field, o as Op) })
const valueModel = computed({
  get: () => { const v = leaf.value?.[op.value]; return v === undefined || (v === true && op.value !== 'eq') ? '' : String(v) },
  set: (v: string) => set(leaf.value!.field, op.value, def.value?.type === 'boolean' ? v === 'true' : v),
})
const picked = (value: string) => computed({
  get: () => ((leaf.value?.[op.value] as unknown[] | undefined) ?? []).includes(value),
  set: (on: boolean) => {
    const now = ((leaf.value?.[op.value] as string[] | undefined) ?? []).filter((x) => x !== value)
    set(leaf.value!.field, op.value, on ? [...now, value] : now)
  },
})
const optionModels = computed(() => (def.value?.options ?? []).filter((o) => !o.archived).map((o) => ({ ...o, model: picked(o.value) })))
const boolOptions = computed(() => [{ value: 'true', label: t('fields.values.yes') }, { value: 'false', label: t('fields.values.no') }])
const fieldOptions = computed(() => [{ value: '', label: t('fields.editor.chooseField') }, ...defs.map((d) => ({ value: d.key, label: d.label }))])
</script>

<template>
  <fieldset class="flex flex-col gap-3 rounded-xl bg-sheet p-4">
    <legend class="sr-only">{{ label }}</legend>
    <p v-if="!defs.length" class="text-muted">{{ t('fields.conditionEditor.noFields') }}</p>
    <div v-else class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
      <UiSelect v-model="fieldModel" :options="fieldOptions" :aria-label="t('fields.conditionEditor.fieldLabel', { label })" />
      <UiSelect v-if="leaf && def?.type !== 'boolean'" v-model="opModel" :options="opOptions(def)" :aria-label="t('fields.conditionEditor.opLabel', { label })" />
      <UiSelect v-else-if="leaf" v-model="valueModel" :options="boolOptions" :aria-label="t('fields.conditionEditor.valueLabel', { label })" />
    </div>
    <div v-if="leaf && (op === 'in' || op === 'notIn')" class="grid gap-x-4 sm:grid-cols-2">
      <UiCheckbox v-for="o in optionModels" :key="o.value" v-model="o.model.value" :label="o.label" />
    </div>
    <UiInput v-else-if="leaf && def?.type !== 'boolean' && op !== 'notEmpty' && op !== 'empty'" v-model="valueModel" :type="def?.type === 'date' ? 'date' : 'text'" :aria-label="t('fields.conditionEditor.valueLabel', { label })" />
  </fieldset>
</template>
