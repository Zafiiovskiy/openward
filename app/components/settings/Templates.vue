<script setup lang="ts">
/** Apply a ready-made clinic setup. Only what is missing is added, so applying twice is safe. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ applied: [] }>()
const { locale } = useI18n()
// The server names templates in the reader's language: fetch again when it changes.
const { data: templates } = await useFetch('/api/templates', { default: () => [], watch: [locale] })
const chosen = ref('')
const { problem: error, busy: pending, run } = useAction()

watch(open, (isOpen) => { if (isOpen) { chosen.value = ''; error.value = '' } })

async function apply() {
  if (!chosen.value) { error.value = t('fields.templates.choose'); return }
  if (!(await run(() => $fetch('/api/templates/apply', { method: 'POST', body: { template: chosen.value } })))) return
  open.value = false
  emit('applied')
}
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t('fields.templates.title')"
    :description="t('fields.templates.description')"
    size="md"
    :submit-label="t('fields.templates.apply')"
    :pending="pending"
    :error="error"
    @submit="apply"
  >
    <UiChoiceCards v-model="chosen" :label="t('fields.templates.template')" min="260px" :options="templates.map((x) => ({ value: x.key, label: x.name, description: x.description }))" />
  </UiFormDialog>
</template>
