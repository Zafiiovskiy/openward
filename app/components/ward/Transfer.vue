<script setup lang="ts">
import { transferInput } from '#shared/schemas/patients'
import type { TransferOptions } from '#shared/types/patients'
import type { StayRef } from '~/composables/usePatientActions'

/** Move a patient to another free bed, or change places with someone (both move in one step). */
const open = defineModel<boolean>('open', { required: true })
const { stay } = defineProps<{ stay: StayRef | null }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const options = ref<TransferOptions>({ free: [], swappable: [] })

const { values, errors, formError, pending, submit, reset } = useForm(transferInput, { bedId: '', swap: false }, async (data) => {
  if (!stay) return
  const result = await $fetch(`/api/admissions/${stay.admissionId}/transfer`, { method: 'POST', body: data })
  // A warning (isolation now shared) belongs to the same news as the move: one message.
  toast.success([result.message, ...result.warnings].join(' '))
  open.value = false
  emit('saved')
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  reset({ bedId: '', swap: false })
  if (!stay) return
  options.value = await $fetch<TransferOptions>(`/api/admissions/${stay.admissionId}/transfer-options`).catch((error) => {
    formError.value = firstError(error)
    return { free: [], swappable: [] }
  })
})
const pick = (bedId: string, swap: boolean) => { values.bedId = bedId; values.swap = swap }
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t('ward.transfer.title')"
    :description="stay ? t('ward.transfer.description', { name: stay.name, bed: stay.bedLabel.toLowerCase() }) : undefined"
    size="md"
    :submit-label="t(values.swap ? 'ward.transfer.swapSubmit' : 'ward.transfer.submit')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <UiField v-slot="f" :label="t('ward.transfer.freeBeds')" :error="errors['bedId']">
      <UiCardGrid v-if="options.free.length" :id="f.id" min="170px" role="radiogroup" :aria-describedby="f.describedBy">
        <UiOptionCard
          v-for="bed in options.free"
          :key="bed.id"
          role="radio"
          :aria-checked="bed.id === values.bedId"
          :title="bed.roomName"
          :subtitle="t('ward.bed.number', { number: bed.number })"
          :selected="bed.id === values.bedId"
          @click="pick(bed.id, false)"
        />
      </UiCardGrid>
      <p v-else class="text-[15px] text-muted">{{ t('ward.transfer.noBeds') }}</p>
    </UiField>
    <UiField v-if="options.swappable.length" v-slot="f" :label="t('ward.transfer.swapWith')" :help="t('ward.transfer.swapHelp')">
      <UiCardGrid :id="f.id" min="170px" role="radiogroup" :aria-describedby="f.describedBy">
        <UiOptionCard
          v-for="other in options.swappable"
          :key="other.bed.id"
          role="radio"
          :aria-checked="other.bed.id === values.bedId"
          :title="other.patient"
          :subtitle="`${other.bed.roomName}, ${t('ward.bed.number', { number: other.bed.number }).toLowerCase()}`"
          :selected="other.bed.id === values.bedId"
          @click="pick(other.bed.id, true)"
        />
      </UiCardGrid>
    </UiField>
  </UiFormDialog>
</template>
