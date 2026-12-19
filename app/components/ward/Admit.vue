<script setup lang="ts">
import { admitInput } from '#shared/schemas/patients'
import type { BedRef, KnownPatient } from '#shared/types/patients'

/**
 * Admit a patient to a free bed. The history number comes first: if it is already on file,
 * the person's details are filled in from their record and the stay is a re-admission.
 */
const open = defineModel<boolean>('open', { required: true })
const { bed = null, historyNo = '' } = defineProps<{ bed?: BedRef | null; historyNo?: string }>()
const emit = defineEmits<{ saved: [patientId: string] }>()
const toast = useToast()

const beds = ref<BedRef[]>([])
/** The record found by history number (dates and ids arrive as plain JSON). */
type Found = Pick<KnownPatient, 'lastName' | 'firstName' | 'patronymic' | 'birthDate'> & { bed: { label: string } | null }
const known = ref<Found | null>(null)
const blank = () => ({ bedId: '', historyNo: '', lastName: '', firstName: '', patronymic: '', birthDate: '', isolation: false })
const { values, errors, formError, pending, submit } = useForm(admitInput, blank(), async (data) => {
  const result = await $fetch('/api/admissions', { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('saved', String(result.patientId))
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  Object.assign(values, blank(), { bedId: bed?.id ?? '', historyNo })
  errors.value = {}
  formError.value = ''
  known.value = null
  beds.value = await $fetch('/api/beds/free').catch(() => [])
  if (bed && !beds.value.some((b) => b.id === bed.id)) beds.value.unshift(bed)
  if (historyNo) await lookup()
})

const isolation = computed({ get: () => values.isolation ?? false, set: (value: boolean) => { values.isolation = value } })
const bedOptions = computed(() => [{ value: '', label: 'Оберіть ліжко' }, ...beds.value.map((b) => ({ value: b.id as string, label: b.label }))])

async function lookup() {
  const number = String(values.historyNo ?? '').trim()
  delete errors.value['historyNo']
  if (!number) { known.value = null; return }
  const { patient } = await $fetch(`/api/history-numbers/${encodeURIComponent(number)}`).catch(() => ({ patient: null }))
  known.value = patient
  if (!patient) return
  if (patient.bed) {
    errors.value['historyNo'] = `${patient.lastName} ${patient.firstName} уже лежить: ${patient.bed.label}.`
    return
  }
  Object.assign(values, { lastName: patient.lastName, firstName: patient.firstName, patronymic: patient.patronymic ?? '', birthDate: patient.birthDate ?? '' })
}
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="known && !known.bed ? 'Прийняти повторно' : 'Прийняти пацієнта'"
    size="md"
    submit-label="Прийняти"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField
        v-slot="f"
        label="Номер історії"
        :error="errors['historyNo']"
        :help="known && !known.bed ? 'Пацієнт уже лікувався тут: дані взято з картки. Перевірте їх.' : undefined"
      >
        <UiInput :id="f.id" v-model="values.historyNo" inputmode="numeric" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" @change="lookup" />
      </UiField>
      <UiField v-slot="f" label="Ліжко" :error="errors['bedId']">
        <UiSelect :id="f.id" v-model="values.bedId" :options="bedOptions" :aria-invalid="f.invalid || undefined" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Прізвище" :error="errors['lastName']">
        <UiInput :id="f.id" v-model="values.lastName" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Ім’я" :error="errors['firstName']">
        <UiInput :id="f.id" v-model="values.firstName" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="По батькові" optional :error="errors['patronymic']">
        <UiInput :id="f.id" v-model="values.patronymic" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Дата народження" optional :error="errors['birthDate']">
        <UiInput :id="f.id" v-model="values.birthDate" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
    </div>
    <UiCheckbox v-model="isolation" label="Ізоляція" help="Ліжко на дошці буде позначене як ізоляція." />
  </UiFormDialog>
</template>
