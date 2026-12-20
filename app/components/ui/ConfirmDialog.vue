<script setup lang="ts">
/**
 * "Are you sure?" built on UiDialog: a sentence of what will happen and two buttons.
 * For actions that destroy data, `requireText` asks the person to type a name first.
 * Use it through `useConfirm()` rather than placing it on a page.
 */
const open = defineModel<boolean>('open', { required: true })
const { cancelLabel, danger = false, requireText } = defineProps<{
  title: string
  text: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  requireText?: string
}>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const typed = ref('')
watch(open, (isOpen) => { if (isOpen) typed.value = '' })
const ready = computed(() => !requireText || typed.value.trim() === requireText)
const submit = () => { if (ready.value) emit('confirm') }
</script>

<template>
  <UiDialog v-model:open="open" :title="title" size="sm" @update:open="(value) => { if (!value) emit('cancel') }">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <p class="text-[17px] leading-[26px]">{{ text }}</p>
      <UiField v-if="requireText" v-slot="f" :label="t('app.ui.confirm.typeToConfirm', { text: requireText })">
        <UiInput :id="f.id" v-model="typed" autocomplete="off" :aria-describedby="f.describedBy" />
      </UiField>
    </form>
    <template #footer>
      <UiButton size="sm" class="h-11" @click="emit('cancel')">{{ cancelLabel ?? t('common.cancel') }}</UiButton>
      <UiButton :variant="danger ? 'danger' : 'primary'" size="sm" class="h-11" :disabled="!ready" @click="submit">{{ confirmLabel }}</UiButton>
    </template>
  </UiDialog>
</template>
