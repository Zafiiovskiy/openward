<script setup lang="ts">
/**
 * One titled part of a long form (the field editor): a heading, a line on what the part decides,
 * then its controls. Parts after the first are divided by a line, so a form reads as a few
 * clear questions instead of one long column.
 */
const { title, description } = defineProps<{ title: string; description?: string }>()
const id = useId()
</script>

<template>
  <section :aria-labelledby="id" class="flex min-w-0 flex-col gap-4 border-t border-line pt-5 first-of-type:border-t-0 first-of-type:pt-0">
    <header class="flex min-w-0 flex-col gap-0.5">
      <h3 :id="id" class="text-[17px] leading-6 font-semibold">{{ title }}</h3>
      <p v-if="description" class="text-[15px] leading-[21px] text-muted">{{ description }}</p>
    </header>
    <slot />
  </section>
</template>
