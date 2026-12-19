<script setup lang="ts">
import { receiveDetails, SOURCE_LABEL, SOURCES, type Source } from '#shared/schemas/stock'
import type { StockRow } from '#shared/types/stock'
import { quantityText } from '#shared/utils/plural'

/** Отримати на склад: what came, how much, its batch and expiry, from where; signed with a PIN. */
const open = defineModel<boolean>('open', { required: true })
const { drugs, drugId = '' } = defineProps<{ drugs: StockRow[]; drugId?: string }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

const blank = () => ({ drugId, quantity: 10, expiresOn: '', batch: '', document: '', source: 'hospital' as Source })
const f = useSignedForm(receiveDetails, blank(), (data, pin) => $fetch('/api/stock/receive', { method: 'POST', body: { ...data, pin } }), () => {
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => { if (isOpen) f.reset(blank()) })

const v = f.values as ReturnType<typeof blank>
const drug = computed(() => drugs.find((d) => d.id === v.drugId))
const amount = computed(() => (drug.value ? quantityText(v.quantity, drug.value.unit) : String(v.quantity)))
const drugOptions = computed(() => [{ value: '', label: 'Оберіть препарат' }, ...drugs.map((d) => ({ value: d.id as string, label: [d.name, d.detail].filter(Boolean).join(', ') }))])
const quantity = computed({ get: () => v.quantity, set: (n: number) => { v.quantity = n } })
const source = computed({ get: () => v.source, set: (s: Source) => { v.source = s } })
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    title="Отримати на склад"
    size="md"
    :submit-label="`Отримати ${amount}`"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="`Отримує ${amount}: ${drug?.name ?? ''}`"
    :form-error="f.formError.value"
    :pin-error="f.pinError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <UiField v-slot="fl" label="Препарат" :error="f.errors.value['drugId']" :help="drug ? `Зараз на складі ${drug.stock} ${drug.unit}, мінімум ${drug.minStock}` : undefined">
      <UiSelect :id="fl.id" v-model="v.drugId" :options="drugOptions" :aria-describedby="fl.describedBy" />
    </UiField>
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="fl" label="Кількість" :error="f.errors.value['quantity']">
        <UiStepper :id="fl.id" v-model="quantity" label="Кількість" :max="10000" />
      </UiField>
      <UiField v-slot="fl" label="Придатний до" :error="f.errors.value['expiresOn']" help="Місяць і рік з упаковки">
        <UiInput :id="fl.id" v-model="v.expiresOn" type="month" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiField v-slot="fl" label="Серія" :error="f.errors.value['batch']">
        <UiInput :id="fl.id" v-model="v.batch" autocapitalize="characters" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiField v-slot="fl" label="Накладна" optional :error="f.errors.value['document']">
        <UiInput :id="fl.id" v-model="v.document" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
    </div>
    <UiField v-slot="fl" label="Звідки" :error="f.errors.value['source']">
      <UiChoiceCards :id="fl.id" v-model="source" label="Звідки" min="150px" :options="SOURCES.map((s) => ({ value: s, label: SOURCE_LABEL[s] }))" />
    </UiField>
  </UiSignDialog>
</template>
