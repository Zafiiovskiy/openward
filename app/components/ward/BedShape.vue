<script setup lang="ts">
import type { BedState } from '#shared/types/board'

/**
 * A bed as on an architect's floor plan, in centimetres: a 90 × 200 cm frame, pillow at the
 * head (top), blanket when someone lies in it. Drawn as a <g> so the rooms view and the floor
 * plan use the same symbol.
 */
const { state, number, selected = false, showNumber = true } = defineProps<{ state: BedState; number: number; selected?: boolean; showNumber?: boolean }>()
const lying = computed(() => state === 'occupied' || state === 'isolation' || state === 'leaving')
const numberFill = computed(() => ({ free: 'var(--line-strong)', leaving: 'var(--ink)', closed: 'transparent' } as Partial<Record<BedState, string>>)[state] ?? 'var(--on-ballpoint)')
</script>

<template>
  <g>
    <rect v-if="selected" x="-8" y="-8" width="106" height="216" rx="12" fill="none" stroke="var(--ballpoint)" stroke-width="4" />
    <template v-if="state === 'isolation'">
      <path d="M-8 28 V208 H98 V28" fill="none" stroke="var(--marigold)" stroke-width="3" />
      <path d="M-8 28 V208 H98 V28" fill="none" stroke="var(--marigold)" stroke-width="9" stroke-linecap="round" stroke-dasharray="0 15" />
    </template>
    <rect class="frame" x="0" y="0" width="90" height="200" rx="4" :fill="state === 'closed' ? 'var(--sheet)' : 'var(--raised)'" :stroke="state === 'closed' ? 'var(--line-strong)' : 'var(--ink)'" stroke-width="2.5" />
    <template v-if="lying">
      <polygon points="0,52 58,52 90,84 90,200 0,200" :fill="state === 'leaving' ? 'url(#ow-hatch)' : 'var(--ballpoint)'" />
      <polygon points="58,52 90,52 90,84" fill="var(--ballpoint-soft)" />
    </template>
    <template v-if="state !== 'closed'">
      <rect x="12" y="8" width="66" height="28" rx="5" fill="var(--raised)" stroke="var(--ink)" stroke-width="2" />
      <path d="M0 52 H90 M58 52 L90 84" fill="none" stroke="var(--ink)" stroke-width="2" />
      <text v-if="showNumber" x="45" y="148" text-anchor="middle" font-size="40" font-weight="600" :fill="numberFill" :stroke="state === 'leaving' ? 'var(--ballpoint-soft)' : 'none'" stroke-width="8" paint-order="stroke">{{ number }}</text>
    </template>
    <path v-else d="M8 8 L82 192 M82 8 L8 192" fill="none" stroke="var(--line-strong)" stroke-width="2" />
    </g>
</template>
