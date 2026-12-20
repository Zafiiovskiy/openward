<script setup lang="ts">
import { Search } from 'lucide-vue-next'

/** The search box over a list; `label` names it for screen readers, since it has no visible label. */
const model = defineModel<string>({ default: '' })
defineProps<{ label: string; placeholder?: string }>()
</script>

<template>
  <label class="relative block min-w-52">
    <Search :size="20" :stroke-width="1.75" class="absolute top-3 left-3 text-muted" aria-hidden="true" />
    <input
      v-model="model"
      type="search"
      :aria-label="label"
      :placeholder="placeholder"
      class="h-11 w-full rounded-lg border border-line-strong bg-paper pr-3.5 pl-10.5 text-base placeholder:text-muted"
    >
  </label>
</template>
