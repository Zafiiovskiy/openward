<script setup lang="ts" generic="T extends string">
/** Switch between views or filters of one list; `count` shows how many each holds. */
const model = defineModel<T>({ required: true })
defineProps<{ label: string; options: { value: T; label: string; count?: string | number }[] }>()
</script>

<template>
  <div role="group" :aria-label="label" class="flex max-w-full flex-wrap gap-1 rounded-lg bg-sheet p-1">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      class="h-10 rounded-[7px] px-3.5 text-[15px] font-semibold whitespace-nowrap select-motion"
      :class="model === option.value ? 'bg-paper text-ink shadow-[0_0_0_1px_var(--line)]' : 'text-muted hover:text-ink'"
      @click="model = option.value"
    >
      {{ option.label }}
      <span v-if="option.count !== undefined" class="font-medium text-muted">{{ option.count }}</span>
    </button>
  </div>
</template>
