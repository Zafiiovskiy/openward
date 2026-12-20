<script setup lang="ts">
import { validateFields } from '#shared/fields/engine'
import type { FieldDef } from '#shared/fields/types'
import { admitInput } from '#shared/schemas/patients'
import type { BedRef, KnownPatient } from '#shared/types/patients'
import { fullName } from '#shared/utils/names'

/**
 * Admit a patient to a free bed. The history number comes first: if it is already on file,
 * the person's details are filled in from their record and the stay is a re-admission.
 * Below the name come the clinic's fields asked on admission (and every required one).
 */
const open = defineModel<boolean>('open', { required: true })
const { bed = null, historyNo = '' } = defineProps<{ bed?: BedRef | null; historyNo?: string }>()
const emit = defineEmits<{ saved: [patientId: string] }>()
const toast = useToast()
const fieldDefs = useFieldDefs()

const asked = (d: FieldDef) => d.type !== 'computed' && (d.askOnAdmit || d.required || Boolean(d.requiredWhen))
const patientDefs = computed(() => fieldDefs.of('patient').filter(asked))
const stayDefs = computed(() => fieldDefs.of('admission').filter(asked))

const beds = ref<BedRef[]>([])
/** The record found by history number (dates and ids arrive as plain JSON). */
type Found = Pick<KnownPatient, 'lastName' | 'firstName' | 'fields'> & { bed: { label: string } | null }
const known = ref<Found | null>(null)
const blank = () => ({ bedId: '', historyNo: '', lastName: '', firstName: '', fields: {} as Record<string, unknown>, stayFields: {} as Record<string, unknown> })

// The shared schema plus the clinic's fields, checked by the same engine as the server.
const schema = admitInput.superRefine((input, ctx) => {
  const only = (defs: FieldDef[]) => new Set(defs.map((d) => d.key))
  for (const [path, defs, values] of [['fields', patientDefs.value, input.fields], ['stayFields', stayDefs.value, input.stayFields]] as const) {
    const all = path === 'fields' ? fieldDefs.of('patient') : fieldDefs.of('admission')
    for (const e of validateFields(all, values, { path, only: only(defs) }).errors) ctx.addIssue({ code: 'custom', path: e.field.split('.'), message: e.message })
  }
})
const { values, errors, formError, pending, submit, reset } = useForm(schema, blank(), async (data) => {
  const result = await $fetch('/api/admissions', { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('saved', String(result.patientId))
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  reset({ ...blank(), bedId: bed?.id ?? '', historyNo })
  known.value = null
  beds.value = await $fetch('/api/beds/free').catch(() => [])
  if (bed && !beds.value.some((b) => b.id === bed.id)) beds.value.unshift(bed)
  if (historyNo) await lookup()
})

const bedOptions = computed(() => [{ value: '', label: t('ward.admit.chooseBed') }, ...beds.value.map((b) => ({ value: b.id as string, label: b.label }))])
const patientFields = computed({ get: () => values.fields as Record<string, unknown>, set: (v) => { values.fields = v } })
const stayFields = computed({ get: () => values.stayFields as Record<string, unknown>, set: (v) => { values.stayFields = v } })

async function lookup() {
  const number = String(values.historyNo ?? '').trim()
  if (!number) { known.value = null; return }
  const { patient } = await $fetch(`/api/history-numbers/${encodeURIComponent(number)}`).catch(() => ({ patient: null }))
  known.value = patient
  if (!patient) return
  if (patient.bed) {
    errors.value = { ...errors.value, historyNo: t('ward.admit.alreadyIn', { name: fullName(patient.lastName, patient.firstName), bed: patient.bed.label }) }
    return
  }
  Object.assign(values, { lastName: patient.lastName, firstName: patient.firstName, fields: { ...patient.fields } })
}
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t(known && !known.bed ? 'ward.admit.readmitTitle' : 'ward.admit.title')"
    size="md"
    :submit-label="t('ward.admit.submit')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField
        v-slot="f"
        :label="t('ward.admit.historyNo')"
        :error="errors['historyNo']"
        :help="known && !known.bed ? t('ward.admit.knownHelp') : undefined"
      >
        <UiInput :id="f.id" v-model="values.historyNo" inputmode="numeric" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" @change="lookup" />
      </UiField>
      <UiField v-slot="f" :label="t('ward.admit.bed')" :error="errors['bedId']">
        <UiSelect :id="f.id" v-model="values.bedId" :options="bedOptions" :aria-invalid="f.invalid || undefined" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="t('ward.admit.lastName')" :error="errors['lastName']">
        <UiInput :id="f.id" v-model="values.lastName" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="t('ward.admit.firstName')" :error="errors['firstName']">
        <UiInput :id="f.id" v-model="values.firstName" autocomplete="off" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
    </div>
    <FieldsForm v-model="patientFields" :defs="patientDefs" :errors="errors" path="fields" />
    <template v-if="stayDefs.length">
      <h3 class="border-t border-line pt-4 text-[15px] font-semibold">{{ t('ward.admit.stay') }}</h3>
      <FieldsForm v-model="stayFields" :defs="stayDefs" :errors="errors" path="stayFields" />
    </template>
  </UiFormDialog>
</template>
