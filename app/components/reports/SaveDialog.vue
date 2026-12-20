<script setup lang="ts">
import { z } from 'zod'
import { reportName } from '#shared/schemas/reports'

/** Name a report before saving it. */
const open = defineModel<boolean>('open', { required: true })
const { name = '', title } = defineProps<{ name?: string; title?: string }>()
const emit = defineEmits<{ save: [name: string] }>()
const form = useForm(z.object({ name: reportName }), { name: '' }, async (data) => {
  emit('save', data.name)
  open.value = false
})
watch(open, (isOpen) => { if (isOpen) form.reset({ name }) })
</script>

<template>
  <UiFormDialog v-model:open="open" :title="title ?? t('reports.save.title')" size="sm" :submit-label="t('reports.save.submit')" @submit="form.submit">
    <UiField v-slot="f" :label="t('reports.save.name')" :error="form.errors.value['name']">
      <UiInput :id="f.id" v-model="form.values.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
  </UiFormDialog>
</template>
