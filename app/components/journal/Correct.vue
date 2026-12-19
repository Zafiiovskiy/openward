<script setup lang="ts">
import { CORRECTION_REASON_LABEL, CORRECTION_REASONS, correctDetails } from '#shared/schemas/stock'
import type { JournalRow } from '#shared/types/administrations'
import { quantityText } from '#shared/utils/plural'

/**
 * Виправити запис: the right quantity (0 if the dose wasn't given) and why. The original line
 * stays in the journal struck through; the correction is a new line under it. Signed.
 */
const open = defineModel<boolean>('open', { required: true })
const { row } = defineProps<{ row: JournalRow | null }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

type Reason = (typeof CORRECTION_REASONS)[number]
const blank = () => ({ quantity: Math.max(0, (row?.quantity ?? 1) - 1), reason: 'quantity' as Reason, note: '' })
const f = useSignedForm(correctDetails, blank(), (data, pin, witness) => $fetch(`/api/administrations/${row!.id}/correct`, { method: 'POST', body: { ...data, pin, ...witness } }), () => {
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => { if (isOpen) f.reset(blank()) })
const v = f.values as ReturnType<typeof blank>
const quantity = computed({ get: () => v.quantity, set: (n: number) => { v.quantity = n } })
const reason = computed({ get: () => v.reason, set: (r: Reason) => { v.reason = r; if (r === 'not_given' || r === 'wrong_patient') v.quantity = 0 } })
const time = (iso: string) => new Date(iso).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
const what = computed(() => (v.quantity === 0 ? 'запис скасовано' : row ? `${quantityText(v.quantity, row.unit)} замість ${row.quantity}` : ''))
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    title="Виправити запис"
    size="md"
    submit-label="Зберегти виправлення"
    :submit-disabled="row?.quantity === v.quantity"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="`${row?.drug ?? ''}: ${what}`"
    :form-error="f.formError.value"
    :pin-error="f.pinError.value"
    :witness="Boolean(row?.controlled)"
    :witness-error="f.witnessError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <div v-if="row" class="rounded-xl bg-sheet px-4 py-3">
      <p class="font-semibold">{{ time(row.givenAt) }}, {{ row.patientName }}</p>
      <p class="text-[15px] text-muted">{{ row.drug }}, {{ quantityText(row.quantity, row.unit) }}, <span class="text-bp italic">{{ displayName(row.signedBy) }}</span></p>
    </div>
    <UiField v-slot="fl" label="Причина" :error="f.errors.value['reason']">
      <UiChoiceCards :id="fl.id" v-model="reason" label="Причина" min="200px" :options="CORRECTION_REASONS.map((r) => ({ value: r, label: CORRECTION_REASON_LABEL[r] }))" />
    </UiField>
    <UiField v-slot="fl" label="Правильна кількість" :error="f.errors.value['quantity']" :help="what" >
      <UiStepper :id="fl.id" v-model="quantity" label="Правильна кількість" :min="0" :max="100" />
    </UiField>
    <UiField v-slot="fl" label="Пояснення" :optional="v.reason !== 'other'" :error="f.errors.value['note']">
      <UiInput :id="fl.id" v-model="v.note" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
    </UiField>
    <p class="text-[13px] leading-[18px] text-muted">
      Початковий запис залишиться в журналі закресленим, а виправлення стане новим рядком під ним.
      <template v-if="v.reason === 'wrong_patient'">Потім спишіть препарат правильному пацієнту.</template>
    </p>
  </UiSignDialog>
</template>
