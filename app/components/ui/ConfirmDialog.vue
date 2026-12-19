<script setup lang="ts">
/**
 * "Are you sure?" built on UiDialog: a sentence of what will happen and two buttons.
 * Use it through `useConfirm()` rather than placing it on a page.
 */
const open = defineModel<boolean>('open', { required: true })
const { cancelLabel = 'Скасувати', danger = false } = defineProps<{
  title: string
  text: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <UiDialog v-model:open="open" :title="title" size="sm" @update:open="(value) => { if (!value) emit('cancel') }">
    <p class="text-[17px] leading-[26px]">{{ text }}</p>
    <template #footer>
      <UiButton size="sm" class="h-11" @click="emit('cancel')">{{ cancelLabel }}</UiButton>
      <UiButton :variant="danger ? 'danger' : 'primary'" size="sm" class="h-11" @click="emit('confirm')">{{ confirmLabel }}</UiButton>
    </template>
  </UiDialog>
</template>
