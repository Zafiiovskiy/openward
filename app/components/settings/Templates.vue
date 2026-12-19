<script setup lang="ts">
/** Apply a ready-made clinic setup. Only what is missing is added, so applying twice is safe. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ applied: [] }>()
const toast = useToast()
const { data: templates } = await useFetch('/api/templates', { default: () => [] })
const chosen = ref('')
const pending = ref(false)
const error = ref('')

watch(open, (isOpen) => { if (isOpen) { chosen.value = ''; error.value = '' } })

async function apply() {
  if (!chosen.value) { error.value = 'Оберіть шаблон.'; return }
  pending.value = true
  error.value = ''
  try {
    const result = await $fetch('/api/templates/apply', { method: 'POST', body: { template: chosen.value } })
    toast.success(result.message)
    open.value = false
    emit('applied')
  } catch (e) {
    error.value = apiErrors(e)[0]?.message ?? GENERIC_ERROR
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    title="Шаблони відділень"
    description="Додасть поля й статуси, яких ще немає. Наявні не змінюються."
    size="md"
    submit-label="Застосувати шаблон"
    :pending="pending"
    :error="error"
    @submit="apply"
  >
    <UiChoiceCards v-model="chosen" label="Шаблон" min="260px" :options="templates.map((t) => ({ value: t.key, label: t.name, description: t.description }))" />
  </UiFormDialog>
</template>
