<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { BoardBed } from '#shared/types/board'
import type { WriteOffDrug, WriteOffOptions } from '#shared/types/administrations'
import { quantityText } from '#shared/utils/plural'

/**
 * Write off a drug for the patient on a bed, in two steps:
 * 1. what and how much (recent drugs for this stay first, search for the rest), and when;
 * 2. sign with your PIN (UiPinStep), which saves the journal line and the stock movement.
 */
const open = defineModel<boolean>('open', { required: true })
const { bed, roomName, canMove = false } = defineProps<{ bed: BoardBed | null; roomName: string; canMove?: boolean }>()
const emit = defineEmits<{ saved: []; transfer: []; discharge: [] }>()

const auth = useAuth()
const toast = useToast()

type Step = 'details' | 'sign'
const step = ref<Step>('details')
const options = ref<WriteOffOptions>({ drugs: [], recent: [] })
const loadError = ref('')
const query = ref('')
const drugId = ref('')
const quantity = ref(1)
const time = ref('')
const pin = ref('')
const errors = ref<Record<string, string>>({})
const formError = ref('')
const pending = ref(false)
const pinStep = ref<{ focus: () => void }>()

/** The other things you can do for this patient, so the dialog is also the way into them. */
const otherActions = computed(() => [
  ...(bed?.patient ? [{ label: 'Картка пацієнта', select: () => { open.value = false; navigateTo(`/patients/${bed.patient!.id}`) } }] : []),
  ...(canMove ? [
    { label: 'Перевести', select: () => { open.value = false; emit('transfer') } },
    { label: 'Виписати', select: () => { open.value = false; emit('discharge') } },
  ] : []),
])

const pad = (n: number) => String(n).padStart(2, '0')
const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

watch(open, async (isOpen) => {
  if (!isOpen || !bed?.admissionId) return
  step.value = 'details'
  query.value = ''
  drugId.value = ''
  quantity.value = 1
  time.value = clock()
  pin.value = ''
  errors.value = {}
  formError.value = ''
  loadError.value = ''
  try {
    options.value = await $fetch('/api/administrations/options', { query: { admissionId: bed.admissionId } })
    drugId.value = options.value.recent[0] ?? ''
  } catch (error) {
    loadError.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  }
})

const byId = computed(() => new Map(options.value.drugs.map((d) => [d.id, d])))
const drug = computed<WriteOffDrug | undefined>(() => byId.value.get(drugId.value))
const recent = computed(() => options.value.recent.map((id) => byId.value.get(id)).filter((d): d is WriteOffDrug => Boolean(d)))
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (q) return options.value.drugs.filter((d) => `${d.name} ${d.detail}`.toLowerCase().includes(q)).slice(0, 12)
  return recent.value.length ? recent.value : options.value.drugs.slice(0, 6)
})
const listLabel = computed(() => (query.value.trim() ? 'Знайдено' : recent.value.length ? 'Нещодавно для цього пацієнта' : 'Препарати відділення'))

const amount = computed(() => (drug.value ? quantityText(quantity.value, drug.value.unit) : String(quantity.value)))
const stockWarning = computed(() => (drug.value && quantity.value > drug.value.stock
  ? `На складі відділення лише ${drug.value.stock} ${drug.value.unit} Списання збережеться, а різницю покаже звіт за місяць.`
  : undefined))

/** Today at the chosen time; a time later than now belongs to yesterday (night shift after midnight). */
function givenAt(): Date {
  const [h, m] = time.value.split(':').map(Number)
  const date = new Date()
  date.setHours(h ?? 0, m ?? 0, 0, 0)
  if (date.getTime() > Date.now() + 5 * 60_000) date.setDate(date.getDate() - 1)
  return date
}
const recordedNote = computed(() => {
  const given = givenAt()
  const now = new Date()
  const day = given.getDate() === now.getDate() ? '' : 'вчора о '
  return `Введено ${day}${clock(given)}, запис о ${clock(now)}`
})

function toSign() {
  errors.value = {}
  formError.value = ''
  if (!drug.value) errors.value['drugId'] = 'Оберіть препарат'
  if (!/^\d{2}:\d{2}$/.test(time.value)) errors.value['givenAt'] = 'Вкажіть час введення'
  if (Object.keys(errors.value).length) return
  pin.value = ''
  step.value = 'sign'
}

async function sign() {
  if (!bed?.admissionId || !drug.value || pending.value) return
  pending.value = true
  errors.value = {}
  try {
    const result = await $fetch('/api/administrations', {
      method: 'POST',
      body: { admissionId: bed.admissionId, drugId: drug.value.id, quantity: quantity.value, givenAt: givenAt().toISOString(), pin: pin.value },
    })
    toast.success(`${result.message}. ${bed.patient?.shortName ?? ''}`.trim())
    open.value = false
    emit('saved')
  } catch (error) {
    const items = apiErrors(error)
    const pinError = items.find((e) => e.field === 'pin')
    if (pinError) {
      errors.value['pin'] = pinError.message
      pin.value = ''
      nextTick(() => pinStep.value?.focus())
    } else {
      for (const item of items) if (item.field) errors.value[item.field] = item.message
      formError.value = items.find((e) => !e.field)?.message ?? (items.length ? '' : GENERIC_ERROR)
      step.value = 'details'
    }
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="step === 'sign' ? 'Підпишіть списання' : (bed?.patient?.fullName ?? 'Списання')"
    :description="step === 'sign' ? undefined : `${roomName}, ліжко ${bed?.number}, історія ${bed?.patient?.historyNo}`"
    size="lg"
  >
    <template v-if="step === 'details' && otherActions.length" #header-actions>
      <UiMenu :label="`Інші дії: ${bed?.patient?.fullName ?? ''}`" :items="otherActions" />
    </template>
    <UiAlert v-if="loadError">{{ loadError }}</UiAlert>

    <form v-else-if="step === 'details'" id="write-off" class="flex flex-col gap-5" novalidate @submit.prevent="toSign">
      <UiAlert v-if="formError">{{ formError }}</UiAlert>
      <div class="flex flex-wrap gap-x-8 gap-y-5">
        <div class="flex min-w-0 flex-[999_1_360px] flex-col gap-2">
          <UiField v-slot="field" label="Препарат" :error="errors['drugId']">
            <UiSearchInput :id="field.id" v-model="query" label="Знайти препарат" placeholder="Знайти препарат" />
          </UiField>
          <span class="text-[13px] leading-[18px] text-muted">{{ listLabel }}</span>
          <UiCardGrid min="150px" role="radiogroup" aria-label="Препарат">
            <UiOptionCard
              v-for="item in shown"
              :key="item.id"
              role="radio"
              :aria-checked="item.id === drugId"
              :title="item.name"
              :subtitle="item.detail"
              :selected="item.id === drugId"
              @click="drugId = item.id"
            />
          </UiCardGrid>
          <p v-if="!shown.length" class="py-2 text-muted">Нічого не знайдено. Перевірте назву.</p>
        </div>
        <div class="flex min-w-0 flex-[1_1_240px] flex-col gap-5">
          <UiField v-slot="field" label="Кількість" :error="errors['quantity']" :help="drug ? `На складі: ${drug.stock} ${drug.unit}` : undefined" :warning="stockWarning">
            <UiStepper :id="field.id" v-model="quantity" label="Кількість" :max="100" />
          </UiField>
          <UiField v-slot="field" label="Час введення" :error="errors['givenAt']" :help="recordedNote">
            <UiInput :id="field.id" v-model="time" type="time" class="max-w-40 tabular-nums" :invalid="field.invalid" :aria-describedby="field.describedBy" />
          </UiField>
        </div>
      </div>
    </form>

    <UiPinStep
      v-else
      ref="pinStep"
      v-model="pin"
      :name="auth.user.value?.name ?? ''"
      :detail="`${amount}: ${drug?.name ?? ''}, ${bed?.patient?.shortName ?? ''}`"
      :error="errors['pin']"
      hint="Ваш PIN — це підпис у журналі. Збережеться після останньої цифри."
      @complete="sign"
    />

    <template #footer>
      <UiButton v-if="step === 'sign'" variant="quiet" size="sm" class="mr-auto h-11" @click="step = 'details'">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />Назад
      </UiButton>
      <UiButton size="sm" class="h-11" @click="open = false">Скасувати</UiButton>
      <UiButton v-if="step === 'details'" type="submit" form="write-off" variant="primary" size="sm" class="h-11" :disabled="Boolean(loadError)">Списати {{ amount }}</UiButton>
      <UiButton v-else variant="primary" size="sm" class="h-11" :disabled="pending || pin.length < 4" @click="sign">Підписати</UiButton>
    </template>
  </UiDialog>
</template>
