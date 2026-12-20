<script setup lang="ts">
import type { StatusTone } from '#shared/fields/types'

/** A short status in words (a bed state, a stay status) in its tone's colour; the words always carry the meaning. */
const { tone = 'neutral' } = defineProps<{ tone?: StatusTone }>()
const TONE: Record<StatusTone, string> = {
  neutral: 'text-muted',
  ballpoint: 'bg-bp-soft text-bp',
  marigold: 'bg-mari text-on-mari',
  danger: 'bg-danger-soft text-danger',
}
</script>

<template>
  <span class="inline-block rounded-md px-2 text-sm leading-6 font-medium whitespace-nowrap" :class="TONE[tone]"><slot /></span>
</template>
