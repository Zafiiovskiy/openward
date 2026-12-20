<script setup lang="ts">
import { z } from 'zod'
import type { BoardBed } from '#shared/types/board'
import type { WriteOffDrug, WriteOffOptions } from '#shared/types/administrations'
import { quantityText, unitText } from '#shared/utils/plural'
import { bedLabel } from '#shared/utils/beds'
import { msg } from '#shared/zod'
import type { MenuItem } from '~/utils/menu'

/**
 * Write off a drug for the patient on a bed, on the shared UiSignDialog:
 * 1. what and how much (recent drugs for this stay first, search for the rest), and when;
 * 2. sign with your PIN, which saves the journal line and the stock movement.
 */
const open = defineModel<boolean>('open', { required: true })
const { bed, roomName, actions = [] } = defineProps<{ bed: BoardBed | null; roomName: string; actions?: MenuItem[] }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuth()

const options = ref<WriteOffOptions>({ drugs: [], recent: [] })
const loadError = ref('')
const query = ref('')

/** The other things you can do for this patient (from the caller), so the dialog is also the way into them. */
const otherActions = computed<MenuItem[]>(() => actions.map((item) => ({ ...item, select: () => { open.value = false; item.select() } })))

const pad = (n: number) => String(n).padStart(2, '0')
const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Today at the chosen time; a time later than now belongs to yesterday (night shift after midnight). */
function givenAtFrom(time: string): Date {
  const [h, m] = time.split(':').map(Number)
  const date = new Date()
  date.setHours(h ?? 0, m ?? 0, 0, 0)
  if (date.getTime() > Date.now() + 5 * 60_000) date.setDate(date.getDate() - 1)
  return date
}

const details = z.object({
  drugId: z.string().min(1, msg('ward.writeOff.chooseDrug')),
  quantity: z.number().int().min(1, msg('ward.writeOff.min')).max(100, msg('ward.writeOff.max')),
  givenAt: z.string().regex(/^\d{2}:\d{2}$/, msg('ward.writeOff.givenAtRequired')),
})
const blank = () => ({ drugId: '', quantity: 1, givenAt: clock() })
const f = useSignedForm(details, blank(), async (data, pin) => {
  const result = await $fetch('/api/administrations', {
    method: 'POST',
    body: { admissionId: bed!.admissionId!, drugId: data.drugId, quantity: data.quantity, givenAt: givenAtFrom(data.givenAt).toISOString(), pin },
  })
  return { message: `${result.message}. ${bed?.patient?.shortName ?? ''}`.trim() }
}, () => {
  open.value = false
  emit('saved')
})
const v = f.values as ReturnType<typeof blank>

watch(open, async (isOpen) => {
  if (!isOpen || !bed?.admissionId) return
  f.reset(blank())
  query.value = ''
  loadError.value = ''
  try {
    options.value = await $fetch('/api/administrations/options', { query: { admissionId: bed.admissionId } })
    v.drugId = options.value.recent[0] ?? ''
  } catch (error) {
    loadError.value = apiErrors(error)[0]?.message ?? genericError()
  }
})

const byId = computed(() => new Map(options.value.drugs.map((d) => [d.id, d])))
const drug = computed<WriteOffDrug | undefined>(() => byId.value.get(v.drugId))
const recent = computed(() => options.value.recent.map((id) => byId.value.get(id)).filter((d): d is WriteOffDrug => Boolean(d)))
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (q) return options.value.drugs.filter((d) => `${d.name} ${d.detail}`.toLowerCase().includes(q)).slice(0, 12)
  return recent.value.length ? recent.value : options.value.drugs.slice(0, 6)
})
const listLabel = computed(() => t(query.value.trim() ? 'ward.writeOff.found' : recent.value.length ? 'ward.writeOff.recent' : 'ward.writeOff.wardDrugs'))

const quantity = computed({ get: () => v.quantity, set: (n: number) => { v.quantity = n } })
const amount = computed(() => (drug.value ? quantityText(v.quantity, drug.value.unit) : String(v.quantity)))
/** "12 амп.": what is in stock, in the drug's unit. */
const inStock = computed(() => (drug.value ? `${drug.value.stock} ${unitText(drug.value.unit)}` : ''))
const stockWarning = computed(() => (drug.value && v.quantity > drug.value.stock ? t('ward.writeOff.stockWarning', { stock: inStock.value }) : undefined))
const recordedNote = computed(() => {
  if (!/^\d{2}:\d{2}$/.test(v.givenAt)) return undefined
  const given = givenAtFrom(v.givenAt)
  const now = new Date()
  const times = { given: clock(given), now: clock(now) }
  return given.getDate() === now.getDate() ? t('ward.writeOff.recordedNote', times) : t('ward.writeOff.recordedNoteYesterday', times)
})
</script>

<template>
  <UiSignDialog
    v-model:open="open"
    v-model:step="f.step.value"
    :title="bed?.patient?.fullName ?? t('ward.writeOff.title')"
    :description="bed ? t('ward.writeOff.description', { bed: bedLabel(roomName, bed.number), historyNo: bed.patient?.historyNo ?? '' }) : undefined"
    :sign-title="t('ward.writeOff.signTitle')"
    size="lg"
    :submit-label="t('ward.writeOff.submit', { amount })"
    :submit-disabled="Boolean(loadError)"
    :signer="auth.user.value?.name ?? ''"
    :sign-detail="t('ward.writeOff.signDetail', { amount, drug: drug?.name ?? '', name: bed?.patient?.shortName ?? '' })"
    :sign-hint="t('ward.writeOff.signHint')"
    :form-error="f.formError.value || loadError"
    :pin-error="f.pinError.value"
    :pending="f.pending.value"
    @next="f.next"
    @sign="f.sign"
  >
    <template v-if="otherActions.length" #header-actions>
      <UiMenu :label="t('ward.moreActions', { name: bed?.patient?.fullName ?? '' })" :items="otherActions" />
    </template>
    <div v-if="!loadError" class="flex flex-wrap gap-x-8 gap-y-5">
      <div class="flex min-w-0 flex-[999_1_360px] flex-col gap-2">
        <UiField v-slot="field" :label="t('ward.writeOff.drug')" :error="f.errors.value['drugId']">
          <UiSearchInput :id="field.id" v-model="query" :label="t('ward.writeOff.findDrug')" :placeholder="t('ward.writeOff.findDrug')" />
        </UiField>
        <span class="text-[13px] leading-[18px] text-muted">{{ listLabel }}</span>
        <UiCardGrid min="150px" role="radiogroup" :aria-label="t('ward.writeOff.drug')">
          <UiOptionCard
            v-for="item in shown"
            :key="item.id"
            role="radio"
            :aria-checked="item.id === v.drugId"
            :title="item.name"
            :subtitle="item.detail"
            :selected="item.id === v.drugId"
            @click="v.drugId = item.id"
          />
        </UiCardGrid>
        <p v-if="!shown.length" class="py-2 text-muted">{{ t('ward.writeOff.nothingFound') }}</p>
      </div>
      <div class="flex min-w-0 flex-[1_1_240px] flex-col gap-5">
        <UiField v-slot="field" :label="t('ward.writeOff.quantity')" :error="f.errors.value['quantity']" :help="drug ? t('ward.writeOff.inStock', { stock: inStock }) : undefined" :warning="stockWarning">
          <UiStepper :id="field.id" v-model="quantity" :label="t('ward.writeOff.quantity')" :max="100" />
        </UiField>
        <UiField v-slot="field" :label="t('ward.writeOff.givenAt')" :error="f.errors.value['givenAt']" :help="recordedNote">
          <UiInput :id="field.id" v-model="v.givenAt" type="time" class="max-w-40 tabular-nums" :invalid="field.invalid" :aria-describedby="field.describedBy" />
        </UiField>
      </div>
    </div>
  </UiSignDialog>
</template>
