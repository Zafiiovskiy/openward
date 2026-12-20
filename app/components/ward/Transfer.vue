<script setup lang="ts">
import { transferInput } from '#shared/schemas/patients'
import type { BedRef } from '#shared/types/patients'
import type { StayRef } from '~/composables/usePatientActions'

/** Move a patient to another free bed, or change places with someone (both move in one step). */
const open = defineModel<boolean>('open', { required: true })
const { stay } = defineProps<{ stay: StayRef | null }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const beds = ref<BedRef[]>([])
/** Beds with someone in them, to swap with: from the board, without this patient's own. */
const taken = ref<{ id: string; roomName: string; number: number; patient: string }[]>([])

const { values, errors, formError, pending, submit } = useForm(transferInput, { bedId: '', swap: false }, async (data) => {
  if (!stay) return
  const result = await $fetch(`/api/admissions/${stay.admissionId}/transfer`, { method: 'POST', body: data })
  // A warning (isolation now shared) belongs to the same news as the move: one message.
  toast.success([result.message, ...result.warnings].join(' '))
  open.value = false
  emit('saved')
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  values.bedId = ''
  errors.value = {}
  formError.value = ''
  values.swap = false
  const [free, board] = await Promise.all([$fetch('/api/beds/free').catch(() => []), $fetch('/api/board').catch(() => null)])
  beds.value = free
  taken.value = (board?.rooms ?? []).flatMap((r) => r.beds.filter((b) => b.patient && b.admissionId !== stay?.admissionId).map((b) => ({ id: b.id, roomName: r.name, number: b.number, patient: b.patient!.shortName })))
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
      <UiCardGrid v-if="beds.length" :id="f.id" min="170px" role="radiogroup" :aria-describedby="f.describedBy">
        <UiOptionCard
          v-for="bed in beds"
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
    <UiField v-if="taken.length" v-slot="f" :label="t('ward.transfer.swapWith')" :help="t('ward.transfer.swapHelp')">
      <UiCardGrid :id="f.id" min="170px" role="radiogroup" :aria-describedby="f.describedBy">
        <UiOptionCard
          v-for="bed in taken"
          :key="bed.id"
          role="radio"
          :aria-checked="bed.id === values.bedId"
          :title="bed.patient"
          :subtitle="`${bed.roomName}, ${t('ward.bed.number', { number: bed.number }).toLowerCase()}`"
          :selected="bed.id === values.bedId"
          @click="pick(bed.id, true)"
        />
      </UiCardGrid>
    </UiField>
  </UiFormDialog>
</template>
