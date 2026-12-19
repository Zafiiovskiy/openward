<script setup lang="ts">
import type { Condition, ConditionLeaf, FieldDef } from '#shared/fields/types'

/**
 * Pick one simple condition: "<field> <is one of / is filled / …> <value>". Covers what
 * clinics need day to day; richer conditions (all/any) can still be set through the API.
 */
const model = defineModel<Condition | null>({ required: true })
const { defs, label } = defineProps<{ defs: FieldDef[]; label: string }>()

type Op = 'in' | 'notIn' | 'eq' | 'gt' | 'lt' | 'notEmpty' | 'empty'
const leaf = computed<ConditionLeaf | null>(() => (model.value && 'field' in model.value ? model.value : null))
const def = computed(() => defs.find((d) => d.key === leaf.value?.field))
const op = computed<Op>(() => (['in', 'notIn', 'eq', 'gt', 'lt', 'notEmpty', 'empty'] as const).find((o) => leaf.value && leaf.value[o] !== undefined) ?? 'notEmpty')

const OPS: Record<string, { value: Op; label: string }[]> = {
  select: [{ value: 'in', label: 'одне з' }, { value: 'notIn', label: 'не одне з' }, { value: 'notEmpty', label: 'заповнено' }, { value: 'empty', label: 'не заповнено' }],
  boolean: [{ value: 'eq', label: 'дорівнює' }],
  number: [{ value: 'eq', label: '=' }, { value: 'gt', label: 'більше' }, { value: 'lt', label: 'менше' }, { value: 'notEmpty', label: 'заповнено' }, { value: 'empty', label: 'не заповнено' }],
  text: [{ value: 'eq', label: 'дорівнює' }, { value: 'notEmpty', label: 'заповнено' }, { value: 'empty', label: 'не заповнено' }],
}
const opsFor = (d?: FieldDef) => OPS[d?.type === 'multiselect' || d?.type === 'staff' ? 'select' : d?.type === 'date' ? 'number' : d?.type === 'longtext' ? 'text' : d?.type ?? 'text'] ?? OPS['text']!

function set(field: string, nextOp: Op, value?: unknown) {
  const d = defs.find((x) => x.key === field)
  if (!d) { model.value = null; return }
  const v = nextOp === 'notEmpty' || nextOp === 'empty' ? true
    : nextOp === 'in' || nextOp === 'notIn' ? (Array.isArray(value) ? value : [])
    : d.type === 'boolean' ? value !== false
    : d.type === 'number' ? Number(String(value ?? 0).replace(',', '.')) || 0 : String(value ?? '')
  model.value = { field, [nextOp]: v } as ConditionLeaf
}

const fieldModel = computed({
  get: () => leaf.value?.field ?? '',
  set: (f: string) => { const d = defs.find((x) => x.key === f); set(f, d ? opsFor(d)[0]!.value : 'notEmpty', d?.type === 'boolean' ? true : undefined) },
})
const opModel = computed({ get: () => op.value as string, set: (o: string) => set(leaf.value!.field, o as Op) })
const valueModel = computed({
  get: () => { const v = leaf.value?.[op.value]; return v === undefined || v === true && op.value !== 'eq' ? '' : String(v) },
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
const fieldOptions = computed(() => [{ value: '', label: 'Оберіть поле' }, ...defs.map((d) => ({ value: d.key, label: d.label }))])
</script>

<template>
  <fieldset class="flex flex-col gap-3 rounded-xl bg-sheet p-4">
    <legend class="sr-only">{{ label }}</legend>
    <p v-if="!defs.length" class="text-muted">Спершу додайте інше поле цього ж об’єкта, від якого залежатиме умова.</p>
    <div v-else class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
      <UiSelect v-model="fieldModel" :options="fieldOptions" :aria-label="`${label}: поле`" />
      <UiSelect v-if="leaf && def?.type !== 'boolean'" v-model="opModel" :options="opsFor(def)" :aria-label="`${label}: умова`" />
      <UiSelect v-else-if="leaf" v-model="valueModel" :options="[{ value: 'true', label: 'так' }, { value: 'false', label: 'ні' }]" :aria-label="`${label}: значення`" />
    </div>
    <div v-if="leaf && (op === 'in' || op === 'notIn')" class="grid gap-x-4 sm:grid-cols-2">
      <UiCheckbox v-for="o in optionModels" :key="o.value" v-model="o.model.value" :label="o.label" />
    </div>
    <UiInput v-else-if="leaf && def?.type !== 'boolean' && op !== 'notEmpty' && op !== 'empty'" v-model="valueModel" :type="def?.type === 'date' ? 'date' : 'text'" :aria-label="`${label}: значення`" />
  </fieldset>
</template>
