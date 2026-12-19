<script setup lang="ts">
/**
 * A bar for a task that takes a moment, with words saying what is happening. Fed by useProgress().
 */
const { value, label } = defineProps<{
  /** 0 to 1. */
  value: number
  label: string
}>()
const percent = computed(() => Math.round(Math.min(Math.max(value, 0), 1) * 100))
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex items-baseline gap-3 text-[15px]">
      <span class="mr-auto min-w-0 truncate font-medium" :title="label">{{ label }}…</span>
      <span class="text-muted tabular-nums" aria-hidden="true">{{ percent }}%</span>
    </div>
    <div class="h-2 overflow-hidden rounded-full bg-sheet" role="progressbar" :aria-label="label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent">
      <div class="h-full rounded-full bg-bp transition-[width] duration-200 ease-glide motion-reduce:transition-none" :style="{ width: `${percent}%` }" />
    </div>
  </div>
</template>
