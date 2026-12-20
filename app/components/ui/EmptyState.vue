<script setup lang="ts">
/** An empty list or page: what is missing and, in the text or the slot, what to do next. */
defineProps<{ title: string; text?: string }>()
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col items-center gap-2 py-20 text-center">
    <p class="text-xl font-semibold">{{ title }}</p>
    <p v-if="text" class="text-muted">{{ text }}</p>
    <slot />
  </div>
</template>
