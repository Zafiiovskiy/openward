<script setup lang="ts">
import { formatValue, isVisible } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'
import type { DetailItem } from '~/components/ui/Details.vue'

/** Custom fields read-only, after any built-in items, in UiDetails' even columns. */
const { defs, values, before = [] } = defineProps<{ defs: FieldDef[]; values: FieldValues; before?: DetailItem[] }>()
const items = computed<DetailItem[]>(() => [
  ...before,
  ...defs.filter((d) => isVisible(d, values)).map((d) => ({ label: d.label, value: formatValue(d, values) })),
])
</script>

<template>
  <UiDetails :items="items" />
</template>
