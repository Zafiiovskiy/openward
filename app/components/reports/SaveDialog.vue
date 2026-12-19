<script setup lang="ts">
import { z } from 'zod'

/** Name a report before saving it. */
const open = defineModel<boolean>('open', { required: true })
const { name = '', title = 'Зберегти звіт' } = defineProps<{ name?: string; title?: string }>()
const emit = defineEmits<{ save: [name: string] }>()
const form = useForm(z.object({ name: z.string().trim().min(1, 'Вкажіть назву').max(80, 'Не довше 80 символів') }), { name: '' }, async (data) => {
  emit('save', data.name)
  open.value = false
})
watch(open, (isOpen) => { if (isOpen) { form.values.name = name; form.errors.value = {} } })
</script>

<template>
  <UiFormDialog v-model:open="open" :title="title" size="sm" submit-label="Зберегти звіт" @submit="form.submit">
    <UiField v-slot="f" label="Назва звіту" :error="form.errors.value['name']">
      <UiInput :id="f.id" v-model="form.values.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
  </UiFormDialog>
</template>
