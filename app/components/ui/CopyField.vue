<script setup lang="ts">
import { Check, Copy } from 'lucide-vue-next'

/** A value shown once (invite link, temporary password) with a copy button. */
const { value, label } = defineProps<{ value: string; label: string }>()
const copied = ref(false)
async function copy() {
  await navigator.clipboard.writeText(value)
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}
</script>

<template>
  <div class="flex gap-2">
    <input :value="value" readonly :aria-label="label" class="h-12 min-w-0 flex-1 rounded-lg border border-line-strong bg-sheet px-3 text-[17px] tabular-nums" @focus="($event.target as HTMLInputElement).select()">
    <UiButton @click="copy">
      <component :is="copied ? Check : Copy" :size="18" :stroke-width="1.75" aria-hidden="true" />
      {{ copied ? t('common.copied') : t('common.copy') }}
    </UiButton>
  </div>
</template>
