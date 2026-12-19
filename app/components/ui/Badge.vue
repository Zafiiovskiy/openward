<script setup lang="ts">
import type { Tone } from '~/utils/beds'

const { tone = 'neutral' } = defineProps<{ tone?: Tone }>()
const TONE: Record<Tone, string> = {
  neutral: 'text-muted',
  ballpoint: 'bg-bp-soft text-bp',
  marigold: 'bg-mari text-on-mari',
  danger: 'bg-danger-soft text-danger',
}
</script>

<template>
  <span class="inline-block rounded-md px-2 text-sm leading-6 font-medium whitespace-nowrap" :class="TONE[tone]"><slot /></span>
</template>
