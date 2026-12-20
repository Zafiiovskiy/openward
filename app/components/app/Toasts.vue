<script setup lang="ts">
import { Check, X } from 'lucide-vue-next'

const { toasts, dismiss } = useToast()
</script>

<template>
  <div role="status" aria-live="polite" class="pointer-events-none fixed right-3 bottom-3 left-3 z-[60] flex flex-col items-end gap-2 sm:left-auto">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="pointer-events-auto flex w-full max-w-[420px] items-center gap-3 rounded-xl bg-ink py-2.5 pr-2 pl-4 text-paper shadow-sheet"
    >
      <Check :size="20" :stroke-width="2" aria-hidden="true" class="shrink-0" />
      <span class="min-w-0 flex-1 text-[15px] leading-[22px]">{{ toast.text }}</span>
      <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-[rgb(255_255_255/0.12)]" :aria-label="t('app.toasts.dismiss')" @click="dismiss(toast.id)">
        <X :size="18" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
