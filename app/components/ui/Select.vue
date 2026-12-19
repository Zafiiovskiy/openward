<script setup lang="ts" generic="T extends string | number">
import { ChevronDown } from 'lucide-vue-next'

/**
 * A native select styled like the inputs: dependable on old browsers and with keyboards. The
 * browser's own arrow is replaced by ours, so it sits the same distance from the edge as the
 * text does from the other side. A `class` goes on the outer box (width), everything else on
 * the select itself (id, aria).
 */
defineOptions({ inheritAttrs: false })
const model = defineModel<T>({ required: true })
const { size = 'md' } = defineProps<{ options: { value: T; label: string }[]; size?: 'md' | 'sm' }>()
const attrs = useAttrs()
const boxClass = computed(() => attrs['class'])
const selectAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class')))
</script>

<template>
  <div class="relative w-full min-w-0" :class="boxClass">
    <select
      v-bind="selectAttrs"
      v-model="model"
      class="w-full min-w-0 appearance-none truncate rounded-lg border border-line-strong bg-paper font-semibold"
      :class="size === 'sm' ? 'h-9 pr-9 pl-3 text-sm' : 'h-12 pr-11 pl-3 text-base'"
    >
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
    <ChevronDown
      :size="size === 'sm' ? 16 : 20"
      :stroke-width="1.75"
      aria-hidden="true"
      class="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted"
      :class="size === 'sm' ? 'right-2.5' : 'right-3.5'"
    />
  </div>
</template>
