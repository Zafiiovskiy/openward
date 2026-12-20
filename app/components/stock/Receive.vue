<script setup lang="ts">
import { MAX_RECEIVE_QUANTITY, receiveDetails, SOURCE_LABEL, SOURCES, type Source } from '#shared/schemas/stock'
import type { StockRow } from '#shared/types/stock'
import { quantityText, unitText } from '#shared/utils/plural'

/** Отримати на склад: what came, how much, its batch and expiry, from where; a delivery of one line, signed with a PIN. */
const open = defineModel<boolean>('open', { required: true })
const { drugs, drugId = '' } = defineProps<{ drugs: Pick<StockRow, 'id' | 'name' | 'detail' | 'unit' | 'stock' | 'minStock'>[]; drugId?: string }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

const blank = () => ({ drugId, quantity: 10, expiresOn: '', batch: '', document: '', source: 'hospital' as Source })
const f = useSignedForm(receiveDetails, blank(), ({ document, source, ...line }, pin) => $fetch('/api/stock/deliveries', {
  method: 'POST',
  body: { document, source, lines: [line], pin },
}).catch(unnestErrors('lines.0.')), () => {
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => { if (isOpen) f.reset(blank()) })

const v = f.values as ReturnType<typeof blank>
const drug = computed(() => drugs.find((d) => d.id === v.drugId))
const amount = computed(() => (drug.value ? quantityText(v.quantity, drug.value.unit) : String(v.quantity)))
const drugOptions = computed(() => [{ value: '', label: t('stock.receive.chooseDrug') }, ...drugs.map((d) => ({ value: d.id as string, label: [d.name, d.detail].filter(Boolean).join(', ') }))])
const quantity = computed({ get: () => v.quantity, set: (n: number) => { v.quantity = n } })
const source = computed({ get: () => v.source, set: (s: Source) => { v.source = s } })
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    :title="t('stock.receive.title')"
    size="md"
    :submit-label="t('stock.receive.submit', { amount })"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="t('stock.receive.signDetail', { amount, drug: drug?.name ?? '' })"
    :form-error="f.formError.value"
    :pin-error="f.pinError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <UiField v-slot="fl" :label="t('stock.receive.drug')" :error="f.errors.value['drugId']" :help="drug ? t('stock.receive.drugHelp', { stock: drug.stock, unit: unitText(drug.unit), min: drug.minStock }) : undefined">
      <UiSelect :id="fl.id" v-model="v.drugId" :options="drugOptions" :aria-describedby="fl.describedBy" />
    </UiField>
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="fl" :label="t('stock.receive.quantity')" :error="f.errors.value['quantity']">
        <UiStepper :id="fl.id" v-model="quantity" :label="t('stock.receive.quantity')" :max="MAX_RECEIVE_QUANTITY" />
      </UiField>
      <UiField v-slot="fl" :label="t('stock.receive.expiresOn')" :error="f.errors.value['expiresOn']" :help="t('stock.receive.expiresHelp')">
        <UiInput :id="fl.id" v-model="v.expiresOn" type="month" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiField v-slot="fl" :label="t('stock.receive.batch')" optional :help="t('stock.receive.batchHelp')" :error="f.errors.value['batch']">
        <UiInput :id="fl.id" v-model="v.batch" autocapitalize="characters" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiField v-slot="fl" :label="t('stock.receive.document')" optional :error="f.errors.value['document']">
        <UiInput :id="fl.id" v-model="v.document" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
    </div>
    <UiField v-slot="fl" :label="t('stock.receive.source')" :error="f.errors.value['source']">
      <UiChoiceCards :id="fl.id" v-model="source" :label="t('stock.receive.source')" min="150px" :options="SOURCES.map((s) => ({ value: s, label: t(SOURCE_LABEL[s]) }))" />
    </UiField>
  </UiSignDialog>
</template>
