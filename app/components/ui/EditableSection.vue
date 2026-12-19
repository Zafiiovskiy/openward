<script setup lang="ts">
/**
 * A block of fields on a record's page. It reads as UiDetails; "Редагувати" turns the same
 * block into a form in place, with the form error on top and Cancel and Save bottom right.
 * Cancelling unsaved changes asks first, the same way everywhere.
 */
const editing = defineModel<boolean>('editing', { required: true })
const { canEdit = false, pending = false, dirty = false, submitLabel = 'Зберегти' } = defineProps<{
  title: string
  tag?: string
  canEdit?: boolean
  pending?: boolean
  error?: string
  dirty?: boolean
  submitLabel?: string
}>()
const emit = defineEmits<{ submit: []; cancel: [] }>()
const { confirm } = useConfirm()
const headingId = useId()

async function cancel() {
  if (dirty && !(await confirm({
    title: 'Скасувати зміни?',
    text: 'Внесені зміни не збережуться.',
    confirmLabel: 'Скасувати зміни',
    cancelLabel: 'Продовжити редагування',
    danger: true,
  }))) return
  editing.value = false
  emit('cancel')
}
</script>

<template>
  <section :aria-labelledby="headingId" class="rounded-2xl border bg-paper" :class="editing ? 'border-2 border-bp' : 'border-line'">
    <header class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 pt-4 sm:px-6">
      <h2 :id="headingId" class="text-xl leading-7 font-semibold">{{ title }}</h2>
      <span v-if="tag" class="text-[13px] text-muted">{{ tag }}</span>
      <UiButton v-if="canEdit && !editing" variant="quiet" size="sm" class="ml-auto h-10" :aria-label="`Редагувати: ${title}`" @click="editing = true">Редагувати</UiButton>
    </header>
    <form v-if="editing" class="flex flex-col gap-5 px-5 pt-3 pb-5 sm:px-6" novalidate @submit.prevent="emit('submit')">
      <UiAlert v-if="error">{{ error }}</UiAlert>
      <slot name="edit" />
      <div class="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        <slot name="footer-start" />
        <UiButton size="sm" class="h-11" @click="cancel">Скасувати</UiButton>
        <UiButton type="submit" variant="primary" size="sm" class="h-11" :disabled="pending">{{ submitLabel }}</UiButton>
      </div>
    </form>
    <div v-else class="px-5 pt-3 pb-5 sm:px-6"><slot /></div>
  </section>
</template>
