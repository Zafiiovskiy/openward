<script setup lang="ts">
import type { DialogSize } from '~/utils/dialog'

/**
 * A dialog whose body is a form. The form-level error is always an alert at the top of the
 * body; field errors stay under their fields (UiField). The footer is always Cancel then the
 * primary action, which submits the form (Enter works too).
 */
const open = defineModel<boolean>('open', { required: true })
const { cancelLabel, pending = false, size = 'md' } = defineProps<{
  title: string
  description?: string
  size?: DialogSize
  submitLabel: string
  cancelLabel?: string
  pending?: boolean
  error?: string
}>()
const emit = defineEmits<{ submit: [] }>()
const formId = useId()
</script>

<template>
  <UiDialog v-model:open="open" :title="title" :description="description" :size="size">
    <template v-if="$slots['header-actions']" #header-actions><slot name="header-actions" /></template>
    <form :id="formId" class="flex flex-col gap-5" novalidate @submit.prevent="emit('submit')">
      <UiAlert v-if="error">{{ error }}</UiAlert>
      <slot />
    </form>
    <template #footer>
      <slot name="footer-start" />
      <UiButton size="sm" class="h-11" @click="open = false">{{ cancelLabel ?? t('common.cancel') }}</UiButton>
      <UiButton type="submit" :form="formId" variant="primary" size="sm" class="h-11" :disabled="pending">{{ submitLabel }}</UiButton>
    </template>
  </UiDialog>
</template>
