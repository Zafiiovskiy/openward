<script setup lang="ts">
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

/** A panel that slides over the page from the left: the main menu on phones. */
const open = defineModel<boolean>('open', { required: true })
defineProps<{ title: string }>()
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-[rgb(16_19_26/0.38)]" />
      <DialogContent :aria-describedby="undefined" class="fixed inset-y-0 left-0 z-50 w-[min(300px,85vw)] overflow-y-auto bg-sheet shadow-sheet">
        <DialogTitle class="sr-only">{{ title }}</DialogTitle>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
