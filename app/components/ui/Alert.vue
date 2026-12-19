<script setup lang="ts">
const { tone = 'danger' } = defineProps<{ tone?: 'danger' | 'info' }>()
</script>

<template>
  <p
    :role="tone === 'danger' ? 'alert' : 'status'"
    class="rounded-lg px-4 py-3 text-[15px] leading-[22px]"
    :class="tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-bp-soft text-ink'"
  >
    <slot />
  </p>
</template>
