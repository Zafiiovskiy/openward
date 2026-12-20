<script setup lang="ts">
import type { StockState } from '#shared/types/stock'

/** A drug's stock state in words and tone: enough, under the minimum, none left. */
const { state } = defineProps<{ state: StockState }>()
const STATE = { ok: { label: 'stock.state.ok', tone: 'neutral' }, low: { label: 'stock.state.low', tone: 'marigold' }, out: { label: 'stock.state.out', tone: 'danger' } } as const
</script>

<template>
  <UiBadge :tone="STATE[state].tone">{{ t(STATE[state].label) }}</UiBadge>
</template>
