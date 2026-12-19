<script setup lang="ts">
/** The OpenWard mark: the architect's door symbol, swing in ballpoint, walls in ink. */
const { size = 32 } = defineProps<{ size?: number }>()
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 48 48" aria-hidden="true" class="shrink-0">
    <path d="M10 38V12A26 26 0 0 1 36 38Z" fill="var(--ballpoint)" />
    <rect x="2" y="38" width="8" height="6" rx="1" fill="var(--ink)" />
    <rect x="36" y="38" width="10" height="6" rx="1" fill="var(--ink)" />
  </svg>
</template>
