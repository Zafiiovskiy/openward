<script setup lang="ts">
import { decimal, formatValue } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'

/**
 * One custom field in a form, drawn by its type with UiField around it, so a clinic's
 * fields look and behave exactly like built-in ones.
 */
const model = defineModel<unknown>()
const { def, values, error, required = false } = defineProps<{ def: FieldDef; values: FieldValues; error?: string; required?: boolean }>()

const label = computed(() => (def.type === 'number' && def.rules.unit ? `${def.label}, ${def.rules.unit}` : def.label))
const text = computed({
  get: () => (model.value === null || model.value === undefined ? '' : typeof model.value === 'number' ? decimal(model.value) : String(model.value)),
  set: (v: string) => { model.value = v },
})
const options = computed(() => [{ value: '', label: t('fields.input.notChosen') }, ...def.options.filter((o) => !o.archived || o.value === model.value).map((o) => ({ value: o.value, label: o.label }))])
const checked = computed({ get: () => model.value === true, set: (v: boolean) => { model.value = v } })
const picked = (value: string) => computed({
  get: () => Array.isArray(model.value) && (model.value as string[]).includes(value),
  set: (on: boolean) => {
    const now = Array.isArray(model.value) ? (model.value as string[]) : []
    model.value = on ? [...now, value] : now.filter((x) => x !== value)
  },
})
const multi = computed(() => def.options.filter((o) => !o.archived || (Array.isArray(model.value) && (model.value as string[]).includes(o.value))).map((o) => ({ ...o, model: picked(o.value) })))
</script>

<template>
  <div v-if="def.type === 'boolean'" class="flex flex-col">
    <UiCheckbox v-model="checked" :label="def.label" :help="def.help ?? undefined" />
    <p v-if="error" class="pl-8 text-sm leading-5 font-medium text-danger">{{ error }}</p>
  </div>

  <fieldset v-else-if="def.type === 'multiselect'" class="flex min-w-0 flex-col gap-0.5">
    <legend class="mb-1 text-sm leading-[18px] font-medium">{{ def.label }} <span v-if="!required" class="font-normal text-muted">{{ t('fields.input.optional') }}</span></legend>
    <UiCheckbox v-for="o in multi" :key="o.value" v-model="o.model.value" :label="o.label" />
    <p v-if="def.help" class="text-[13px] leading-[18px] text-muted">{{ def.help }}</p>
    <p v-if="error" class="text-sm leading-5 font-medium text-danger">{{ error }}</p>
  </fieldset>

  <UiField v-else v-slot="f" :label="label" :optional="!required && def.type !== 'computed'" :help="def.help ?? undefined" :error="error">
    <UiInput v-if="def.type === 'computed'" :id="f.id" :model-value="formatValue(def, values)" readonly :aria-describedby="f.describedBy" />
    <UiTextarea v-else-if="def.type === 'longtext'" :id="f.id" v-model="text" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    <UiSelect v-else-if="def.type === 'select' || def.type === 'staff'" :id="f.id" v-model="text" :options="options" :aria-invalid="f.invalid || undefined" :aria-describedby="f.describedBy" />
    <UiInput v-else-if="def.type === 'date'" :id="f.id" v-model="text" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    <UiInput v-else-if="def.type === 'number'" :id="f.id" v-model="text" inputmode="decimal" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    <UiInput v-else :id="f.id" v-model="text" :invalid="f.invalid" :aria-describedby="f.describedBy" />
  </UiField>
</template>
