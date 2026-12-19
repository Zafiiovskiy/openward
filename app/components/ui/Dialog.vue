<script setup lang="ts">
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { X } from 'lucide-vue-next'

/** The pop-up over the page used for write-offs, invites, corrections and receiving stock. */
const open = defineModel<boolean>('open', { required: true })
const { width = '760px' } = defineProps<{ title: string; description?: string; width?: string }>()
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 bg-[rgb(16_19_26/0.38)]" />
      <DialogContent
        class="fixed top-24 left-1/2 max-h-[calc(100vh-8rem)] w-[min(var(--dialog-width),calc(100%-32px))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-line bg-paper shadow-sheet"
        :style="{ '--dialog-width': width }"
      >
        <header class="flex items-start gap-3 border-b border-line px-6 pt-5 pb-4">
          <div class="min-w-0 flex-1">
            <DialogTitle class="text-[26px] leading-8 font-semibold">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="mt-0.5 text-[15px] text-muted">{{ description }}</DialogDescription>
          </div>
          <slot name="header-actions" />
          <DialogClose class="grid size-10 place-items-center rounded-lg bg-sheet" aria-label="Закрити">
            <X :size="20" :stroke-width="1.75" aria-hidden="true" />
          </DialogClose>
        </header>
        <div class="px-6 py-5"><slot /></div>
        <footer v-if="$slots['footer']" class="flex flex-wrap items-center gap-3 border-t border-line px-6 pt-4 pb-5">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
