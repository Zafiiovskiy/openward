<script setup lang="ts">
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { X } from 'lucide-vue-next'

/**
 * The base pop-up over the page. Every dialog in OpenWard is this one, directly or through
 * UiFormDialog / UiConfirmDialog: same overlay, same header with title and close button,
 * same body padding, same footer with the actions on the right.
 */
import type { DialogSize } from '~/utils/dialog'

const SIZE: Record<DialogSize, string> = { sm: '480px', md: '640px', lg: '820px' }

const open = defineModel<boolean>('open', { required: true })
const { size = 'md', blocking = false } = defineProps<{
  title: string
  description?: string
  size?: DialogSize
  /** Covers the page completely and can't be dismissed (the locked station): no close button, Escape or outside click. */
  blocking?: boolean
}>()
const stay = (event: Event) => { if (blocking) event.preventDefault() }
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40" :class="blocking ? 'bg-sheet' : 'bg-[rgb(16_19_26/0.38)]'" />
      <DialogContent
        class="fixed left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(var(--dialog-width),calc(100%-24px))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-line bg-paper shadow-sheet"
        :class="blocking ? 'top-1/2 -translate-y-1/2' : 'top-4 sm:top-20 sm:max-h-[calc(100dvh-7rem)]'"
        :style="{ '--dialog-width': SIZE[size] }"
        @escape-key-down="stay"
        @pointer-down-outside="stay"
        @interact-outside="stay"
      >
        <header class="flex flex-wrap items-start gap-3 border-b border-line px-5 pt-5 pb-4 sm:px-6">
          <div class="min-w-0 flex-1">
            <DialogTitle class="text-2xl leading-8 font-semibold sm:text-[26px]">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="mt-0.5 text-[15px] text-muted">{{ description }}</DialogDescription>
          </div>
          <slot name="header-actions" />
          <DialogClose v-if="!blocking" class="grid size-10 shrink-0 place-items-center rounded-lg bg-sheet" :aria-label="t('common.close')">
            <X :size="20" :stroke-width="1.75" aria-hidden="true" />
          </DialogClose>
        </header>
        <div class="px-5 py-5 sm:px-6"><slot /></div>
        <footer v-if="$slots['footer']" class="flex flex-wrap items-center justify-end gap-3 border-t border-line px-5 pt-4 pb-5 sm:px-6">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
