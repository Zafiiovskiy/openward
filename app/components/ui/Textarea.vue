<script setup lang="ts">
/** Several lines of text, styled like UiInput. */
const model = defineModel<string>({ default: '' })
const { invalid = false, rows = 3 } = defineProps<{ invalid?: boolean; rows?: number }>()
</script>

<template>
  <textarea
    v-model="model"
    :rows="rows"
    :aria-invalid="invalid || undefined"
    class="w-full min-w-0 rounded-lg border bg-paper px-3 py-2.5 text-[17px] leading-6 placeholder:text-muted"
    :class="invalid ? 'border-danger' : 'border-line-strong'"
  />
</template>
