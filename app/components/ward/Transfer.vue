<script setup lang="ts">
import { transferInput } from '#shared/schemas/patients'
import type { BedRef } from '#shared/types/patients'
import type { StayRef } from '~/composables/usePatientActions'

/** Move a patient to another free bed. */
const open = defineModel<boolean>('open', { required: true })
const { stay } = defineProps<{ stay: StayRef | null }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const beds = ref<BedRef[]>([])

const { values, errors, formError, pending, submit } = useForm(transferInput, { bedId: '' }, async (data) => {
  if (!stay) return
  const result = await $fetch(`/api/admissions/${stay.admissionId}/transfer`, { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('saved')
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  values.bedId = ''
  errors.value = {}
  formError.value = ''
  beds.value = await $fetch('/api/beds/free').catch(() => [])
})
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t('ward.transfer.title')"
    :description="stay ? t('ward.transfer.description', { name: stay.name, bed: stay.bedLabel.toLowerCase() }) : undefined"
    size="md"
    :submit-label="t('ward.transfer.submit')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <UiField v-slot="f" :label="t('ward.transfer.freeBeds')" :error="errors['bedId']">
      <UiCardGrid v-if="beds.length" :id="f.id" min="170px" role="radiogroup" :aria-describedby="f.describedBy">
        <UiOptionCard
          v-for="bed in beds"
          :key="bed.id"
          role="radio"
          :aria-checked="bed.id === values.bedId"
          :title="bed.roomName"
          :subtitle="t('ward.bed.number', { number: bed.number })"
          :selected="bed.id === values.bedId"
          @click="values.bedId = bed.id"
        />
      </UiCardGrid>
      <UiEmptyState v-else :title="t('ward.transfer.noBeds')" :text="t('ward.transfer.noBedsText')" />
    </UiField>
  </UiFormDialog>
</template>
