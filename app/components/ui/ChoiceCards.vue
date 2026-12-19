<script setup lang="ts" generic="T extends string">
/**
 * A radio group drawn as even cards: same width and height, label on one line,
 * description clamped to two lines (full text in the tooltip).
 */
const model = defineModel<T>({ required: true })
const { min = '240px' } = defineProps<{ label: string; options: { value: T; label: string; description?: string }[]; min?: string }>()
</script>

<template>
  <UiCardGrid role="radiogroup" :aria-label="label" :min="min">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="model === option.value"
      :title="option.description ? `${option.label}: ${option.description}` : option.label"
      class="flex h-full min-h-16 min-w-0 flex-col justify-center rounded-xl border px-3.5 py-2.5 text-left select-motion"
      :class="model === option.value ? 'selected-edge bg-bp-soft' : 'border-line-strong bg-paper hover:border-ink'"
      @click="model = option.value"
    >
      <span class="truncate text-base font-semibold">{{ option.label }}</span>
      <span v-if="option.description" class="line-clamp-2 min-h-9 text-[13px] leading-[18px] text-muted">{{ option.description }}</span>
    </button>
  </UiCardGrid>
</template>
