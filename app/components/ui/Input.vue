<script setup lang="ts">
/** A one-line text box inside UiField; `invalid` when the field has an error. */
const model = defineModel<string>({ default: '' })
const { invalid = false } = defineProps<{ invalid?: boolean }>()
</script>

<template>
  <input
    v-model="model"
    :aria-invalid="invalid || undefined"
    class="h-12 w-full min-w-0 rounded-lg border bg-paper px-3 text-[17px] placeholder:text-muted read-only:bg-sheet"
    :class="invalid ? 'border-danger' : 'border-line-strong'"
  >
</template>
