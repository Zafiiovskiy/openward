<script setup lang="ts">
import { adjustDetails, MAX_STOCK } from '#shared/schemas/stock'
import { unitText } from '#shared/utils/plural'

/** Виправити залишок: after counting the shelf, set the real number and say why; a recount of one drug, signed. */
const open = defineModel<boolean>('open', { required: true })
const { drug } = defineProps<{ drug: { id: string; name: string; unit: string; stock: number } | null }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

const blank = () => ({ drugId: drug?.id ?? '', actual: drug?.stock ?? 0, reason: '' })
const f = useSignedForm(adjustDetails, blank(), (count, pin) => $fetch('/api/stock/recount', {
  method: 'POST',
  body: { counts: [count], requireChange: true, pin },
}).catch(unnestErrors('counts.0.')), () => {
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => { if (isOpen) f.reset(blank()) })
const v = f.values as ReturnType<typeof blank>
const actual = computed({ get: () => v.actual, set: (n: number) => { v.actual = n } })
const diff = computed(() => v.actual - (drug?.stock ?? 0))
const unit = computed(() => (drug ? unitText(drug.unit) : ''))
const diffText = computed(() => (diff.value === 0 ? t('stock.adjust.noChange') : t('stock.adjust.difference', { difference: `${diff.value > 0 ? '+' : '−'}${Math.abs(diff.value)}`, unit: unit.value })))
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    :title="t('stock.adjust.title')"
    :description="drug ? t('stock.adjust.description', { drug: drug.name, stock: drug.stock, unit }) : undefined"
    size="sm"
    :submit-label="t('stock.adjust.title')"
    :submit-disabled="diff === 0"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="`${drug?.name ?? ''}: ${drug?.stock} → ${v.actual} ${unit}`"
    :form-error="f.formError.value"
    :pin-error="f.pinError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <UiField v-slot="fl" :label="t('stock.adjust.actual')" :error="f.errors.value['actual']" :help="diffText">
      <UiStepper :id="fl.id" v-model="actual" :label="t('stock.adjust.actualShort')" :min="0" :max="MAX_STOCK" />
    </UiField>
    <UiField v-slot="fl" :label="t('stock.adjust.reason')" :error="f.errors.value['reason']" :help="t('stock.adjust.reasonHelp')">
      <UiInput :id="fl.id" v-model="v.reason" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
    </UiField>
  </UiSignDialog>
</template>
