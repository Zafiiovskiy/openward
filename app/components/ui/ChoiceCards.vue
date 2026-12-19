<script setup lang="ts" generic="T extends string">
/** A radio group drawn as cards with a line of explanation each: roles, sources, reasons. */
const model = defineModel<T>({ required: true })
defineProps<{ label: string; options: { value: T; label: string; description?: string }[]; columns?: number }>()
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="grid gap-2" :style="{ gridTemplateColumns: `repeat(${columns ?? 2}, minmax(0, 1fr))` }">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="model === option.value"
      class="flex min-h-16 flex-col justify-center rounded-lg px-3.5 py-2.5 text-left"
      :class="model === option.value ? 'border-2 border-bp bg-bp-soft' : 'border border-line-strong bg-paper hover:border-ink'"
      @click="model = option.value"
    >
      <span class="text-base font-semibold">{{ option.label }}</span>
      <span v-if="option.description" class="text-[13px] leading-[18px] text-muted">{{ option.description }}</span>
    </button>
  </div>
</template>
