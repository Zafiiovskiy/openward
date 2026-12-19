<script setup lang="ts" generic="T extends string | number">
/** A native select styled like the inputs: dependable on old browsers and with keyboards. */
const model = defineModel<T>({ required: true })
defineProps<{ options: { value: T; label: string }[]; size?: 'md' | 'sm' }>()
</script>

<template>
  <select
    v-model="model"
    class="w-full min-w-0 rounded-lg border border-line-strong bg-paper font-semibold"
    :class="size === 'sm' ? 'h-9 pr-8 pl-3 text-sm' : 'h-12 px-3 text-base'"
  >
    <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
  </select>
</template>
