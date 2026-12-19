<script setup lang="ts">
import type { BedState } from '#shared/types/board'

/** A bed for the rooms view: the plan symbol in a small SVG of its own. */
defineProps<{ state: BedState; number: number; selected?: boolean }>()
</script>

<template>
  <svg width="76" height="150" viewBox="-12 -12 114 224" aria-hidden="true" class="block h-auto w-16 overflow-visible sm:w-[76px]">
    <WardBedShape :state="state" :number="number" :selected="selected" />
  </svg>
</template>
