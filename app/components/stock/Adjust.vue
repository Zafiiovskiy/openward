<script setup lang="ts">
import { adjustDetails } from '#shared/schemas/stock'

/** Виправити залишок: after counting the shelf, set the real number and say why; signed. */
const open = defineModel<boolean>('open', { required: true })
const { drug } = defineProps<{ drug: { id: string; name: string; unit: string; stock: number } | null }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

const blank = () => ({ drugId: drug?.id ?? '', actual: drug?.stock ?? 0, reason: '' })
const f = useSignedForm(adjustDetails, blank(), (data, pin) => $fetch('/api/stock/adjust', { method: 'POST', body: { ...data, pin } }), () => {
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => { if (isOpen) f.reset(blank()) })
const v = f.values as ReturnType<typeof blank>
const actual = computed({ get: () => v.actual, set: (n: number) => { v.actual = n } })
const diff = computed(() => v.actual - (drug?.stock ?? 0))
const diffText = computed(() => (diff.value === 0 ? 'Без змін' : `${diff.value > 0 ? '+' : '−'}${Math.abs(diff.value)} ${drug?.unit ?? ''} до обліку`))
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    title="Виправити залишок"
    :description="drug ? `${drug.name}: за обліком ${drug.stock} ${drug.unit}` : undefined"
    size="sm"
    submit-label="Виправити залишок"
    :submit-disabled="diff === 0"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="`${drug?.name ?? ''}: ${drug?.stock} → ${v.actual} ${drug?.unit ?? ''}`"
    :form-error="f.formError.value"
    :pin-error="f.pinError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <UiField v-slot="fl" label="Є на полиці насправді" :error="f.errors.value['actual']" :help="diffText">
      <UiStepper :id="fl.id" v-model="actual" label="Є на полиці" :min="0" :max="100000" />
    </UiField>
    <UiField v-slot="fl" label="Причина" :error="f.errors.value['reason']" help="Наприклад, перерахунок у кінці місяця, розбита ампула">
      <UiInput :id="fl.id" v-model="v.reason" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
    </UiField>
  </UiSignDialog>
</template>
