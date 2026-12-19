<script setup lang="ts">
import { isRequired, isVisible, validateFields } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'

/**
 * A group of custom fields in a form. Fields appear and become required as their conditions
 * change; errors come from useForm under the keys `<path>.<key>`.
 */
const values = defineModel<Record<string, unknown>>({ required: true })
const { defs, errors, path = 'fields', context = {} } = defineProps<{
  defs: FieldDef[]
  errors: Record<string, string>
  path?: string
  /** Other stored values the conditions may read (the rest of the record). */
  context?: FieldValues
}>()
const all = computed(() => ({ ...context, ...values.value } as FieldValues))
/** Typed values (numbers parsed) so computed fields preview correctly while typing. */
const typed = computed(() => ({ ...context, ...validateFields(defs, all.value).values } as FieldValues))
const shown = computed(() => defs.filter((d) => isVisible(d, all.value)))
const wide = (d: FieldDef) => d.type === 'longtext' || d.type === 'multiselect'
</script>

<template>
  <div v-if="shown.length" class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
    <FieldsInput
      v-for="def in shown"
      :key="def.key"
      v-model="values[def.key]"
      :class="wide(def) && 'sm:col-span-2'"
      :def="def"
      :values="typed"
      :required="isRequired(def, all)"
      :error="errors[`${path}.${def.key}`]"
    />
  </div>
</template>
