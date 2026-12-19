<script setup lang="ts">
import { patientFields, stayInput } from '#shared/schemas/patients'
import type { BoardBed } from '#shared/types/board'
import type { PatientDetail } from '#shared/types/patients'
import { ageYears, formatDay } from '#shared/utils/dates'
import { pluralUk } from '#shared/utils/plural'
import type { StayRef } from '~/composables/usePatientActions'

definePageMeta({ can: 'patients.view' })

const route = useRoute()
const auth = useAuth()
const toast = useToast()
const { discharge } = usePatientActions()
const id = computed(() => String(route.params['id']))
// Typed explicitly: on a path built at run time Nuxt serializes branded ids into objects.
const { data: p, error, refresh } = await useFetch<PatientDetail>(() => `/api/patients/${id.value}`)
useHead({ title: () => (p.value ? `${p.value.lastName} ${p.value.firstName}` : 'Пацієнт') })

const problem = ref('')
const onWard = computed(() => Boolean(p.value?.stay && !p.value.stay.dischargedAt))
const fullName = computed(() => (p.value ? [p.value.lastName, p.value.firstName, p.value.patronymic].filter(Boolean).join(' ') : ''))
const shortFull = computed(() => (p.value ? `${p.value.lastName} ${p.value.firstName}` : ''))
const age = computed(() => (p.value?.birthDate ? ageYears(p.value.birthDate) : null))
const stayDays = computed(() => {
  const stay = p.value?.stay
  if (!stay) return null
  const end = stay.dischargedAt ? Date.parse(stay.dischargedAt) : Date.now()
  return Math.max(0, Math.floor((end - Date.parse(stay.admittedAt)) / 86_400_000))
})
const metaLine = computed(() => [
  p.value && `Історія ${p.value.historyNo}`,
  age.value !== null && `${age.value} ${pluralUk(age.value, ['рік', 'роки', 'років'])}`,
  onWard.value && p.value?.stay?.bed?.label,
].filter(Boolean).join(', '))
const daysText = (n: number) => `${n} ${pluralUk(n, ['день', 'дні', 'днів'])}`

/* ---- actions ---- */
const writeOffOpen = ref(false)
const transferOpen = ref(false)
const admitOpen = ref(false)
const stayRef = computed<StayRef | null>(() => (onWard.value && p.value?.stay?.bed ? { admissionId: p.value.stay.id, name: shortFull.value, bedLabel: p.value.stay.bed.label } : null))
const boardBed = computed<BoardBed | null>(() => {
  const stay = p.value?.stay
  if (!p.value || !stay?.bed || !onWard.value) return null
  return {
    id: stay.bed.id, number: stay.bed.number, state: stay.state === 'out' ? 'occupied' : stay.state, admissionId: stay.id,
    patient: { id: p.value.id, shortName: `${p.value.lastName} ${p.value.firstName.charAt(0)}.`, fullName: shortFull.value, historyNo: p.value.historyNo },
  }
})

async function startDischarge() {
  if (!stayRef.value) return
  problem.value = ''
  const result = await discharge(stayRef.value)
  if (result.error) problem.value = result.error
  if (result.done) await refresh()
}

/* ---- the person ---- */
const editingPerson = ref(false)
const personInitial = () => ({ lastName: p.value?.lastName ?? '', firstName: p.value?.firstName ?? '', patronymic: p.value?.patronymic ?? '', birthDate: p.value?.birthDate ?? '' })
const person = useForm(patientFields, personInitial(), async (data) => {
  const result = await $fetch(`/api/patients/${id.value}`, { method: 'PATCH', body: data })
  toast.success(result.message)
  editingPerson.value = false
  await refresh()
})
const personDirty = computed(() => JSON.stringify({ ...person.values }) !== JSON.stringify(personInitial()))
watch(editingPerson, (on) => { if (on) { Object.assign(person.values, personInitial()); person.errors.value = {}; person.formError.value = '' } })

/* ---- the stay ---- */
const editingStay = ref(false)
const stayInitial = () => ({ plannedDischargeOn: p.value?.stay?.plannedDischargeOn ?? '', isolation: p.value?.stay?.isolation ?? false })
const stay = useForm(stayInput, stayInitial(), async (data) => {
  if (!p.value?.stay) return
  const result = await $fetch(`/api/admissions/${p.value.stay.id}`, { method: 'PATCH', body: data })
  toast.success(result.message)
  editingStay.value = false
  await refresh()
})
const stayDirty = computed(() => JSON.stringify({ ...stay.values }) !== JSON.stringify(stayInitial()))
watch(editingStay, (on) => { if (on) { Object.assign(stay.values, stayInitial()); stay.errors.value = {}; stay.formError.value = '' } })
const isolation = computed({ get: () => stay.values.isolation, set: (value: boolean) => { stay.values.isolation = value } })

const personItems = computed(() => (p.value
  ? [
      { label: 'Прізвище', value: p.value.lastName },
      { label: 'Ім’я', value: p.value.firstName },
      { label: 'По батькові', value: p.value.patronymic },
      { label: 'Дата народження', value: p.value.birthDate ? `${formatDay(p.value.birthDate)}, ${age.value} р.` : null },
      { label: 'Номер історії', value: p.value.historyNo },
    ]
  : []))
const stayItems = computed(() => {
  const s = p.value?.stay
  if (!s) return []
  return [
    { label: 'Ліжко', value: s.bed?.label },
    { label: 'Прийнято', value: formatDate(s.admittedAt), note: stayDays.value !== null ? daysText(stayDays.value) : undefined },
    s.dischargedAt
      ? { label: 'Виписано', value: formatDate(s.dischargedAt) }
      : { label: 'Планова виписка', value: s.plannedDischargeOn ? formatDay(s.plannedDischargeOn) : null },
    { label: 'Ізоляція', value: s.isolation ? 'так' : 'ні' },
  ]
})
</script>

<template>
  <AppPage :title="fullName || 'Пацієнт'" :back="{ to: '/patients', label: 'Пацієнти' }">
    <template v-if="p" #subtitle>
      <span>{{ metaLine }}</span>
      <UiBadge v-if="p.stay && p.stay.state !== 'occupied'" :tone="PATIENT_STATE_TONE[p.stay.state]">{{ PATIENT_STATE_LABEL[p.stay.state] }}</UiBadge>
    </template>
    <template v-if="p" #actions>
      <div v-if="onWard" class="flex flex-wrap gap-3">
        <UiButton v-if="auth.can('patients.move')" class="h-12" @click="transferOpen = true">Перевести</UiButton>
        <UiButton v-if="auth.can('patients.move')" class="h-12" @click="startDischarge">Виписати</UiButton>
        <UiButton v-if="auth.can('administrations.write')" variant="primary" class="h-12" @click="writeOffOpen = true">Списати препарат</UiButton>
      </div>
      <UiButton v-else-if="auth.can('patients.move')" variant="primary" class="h-12" @click="admitOpen = true">Прийняти знову</UiButton>
    </template>

    <UiAlert v-if="error">{{ error.statusCode === 404 ? 'Такого пацієнта немає. Можливо, посилання застаріло.' : 'Не вдалося завантажити картку. Оновіть сторінку.' }}</UiAlert>

    <div v-else-if="p" class="flex flex-col gap-5">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div class="flex min-w-0 flex-col gap-5">
          <UiEditableSection
            v-model:editing="editingPerson"
            title="Основні дані"
            :can-edit="auth.can('patients.edit')"
            :pending="person.pending.value"
            :error="person.formError.value"
            :dirty="personDirty"
            @submit="person.submit"
          >
            <UiDetails :items="personItems" />
            <template #edit>
              <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                <UiField v-slot="f" label="Прізвище" :error="person.errors.value['lastName']">
                  <UiInput :id="f.id" v-model="person.values.lastName" :invalid="f.invalid" :aria-describedby="f.describedBy" />
                </UiField>
                <UiField v-slot="f" label="Ім’я" :error="person.errors.value['firstName']">
                  <UiInput :id="f.id" v-model="person.values.firstName" :invalid="f.invalid" :aria-describedby="f.describedBy" />
                </UiField>
                <UiField v-slot="f" label="По батькові" optional :error="person.errors.value['patronymic']">
                  <UiInput :id="f.id" v-model="person.values.patronymic" :invalid="f.invalid" :aria-describedby="f.describedBy" />
                </UiField>
                <UiField v-slot="f" label="Дата народження" optional :error="person.errors.value['birthDate']">
                  <UiInput :id="f.id" v-model="person.values.birthDate" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" />
                </UiField>
              </div>
              <p class="text-[13px] leading-[18px] text-muted">Номер історії не змінюється. Ліжко змінюється переведенням.</p>
            </template>
          </UiEditableSection>

          <UiEditableSection
            v-if="p.stay"
            v-model:editing="editingStay"
            :title="onWard ? 'Перебування' : 'Останнє перебування'"
            :can-edit="onWard && auth.can('patients.move')"
            :pending="stay.pending.value"
            :error="stay.formError.value"
            :dirty="stayDirty"
            @submit="stay.submit"
          >
            <UiDetails :items="stayItems" />
            <template #edit>
              <UiField v-slot="f" label="Планова виписка" optional help="У день виписки ліжко на дошці буде позначене «виписка сьогодні»." :error="stay.errors.value['plannedDischargeOn']">
                <UiInput :id="f.id" v-model="stay.values.plannedDischargeOn" type="date" class="max-w-56" :invalid="f.invalid" :aria-describedby="f.describedBy" />
              </UiField>
              <UiCheckbox v-model="isolation" label="Ізоляція" />
            </template>
          </UiEditableSection>

          <section class="rounded-2xl border border-dashed border-line-strong px-5 py-5 sm:px-6">
            <h2 class="text-xl leading-7 font-semibold">Додаткові поля</h2>
            <p class="mt-1 max-w-[60ch] text-muted">Діагноз, вага, алергії та інші поля відділення з’являться тут, коли їх налаштують.</p>
          </section>
        </div>

        <aside class="flex min-w-0 flex-col gap-5" aria-label="Історія пацієнта">
          <section class="rounded-2xl border border-line px-5 py-4">
            <h2 class="text-lg font-semibold">Історія перебування</h2>
            <ol class="mt-3 flex flex-col gap-3">
              <li v-for="(e, i) in [...p.events].reverse()" :key="i" class="flex gap-3">
                <span aria-hidden="true" class="mt-2 size-2 shrink-0 rounded-full" :class="i === 0 ? 'bg-bp' : 'bg-line-strong'" />
                <span class="flex min-w-0 flex-col">
                  <span class="break-words">{{ e.text }}</span>
                  <span class="text-[13px] leading-[18px] text-muted">{{ formatWhen(e.at) }}<template v-if="e.by">, {{ displayName(e.by) }}</template></span>
                </span>
              </li>
            </ol>
          </section>

          <section class="rounded-2xl border border-line px-5 py-4">
            <h2 class="text-lg font-semibold">Списано</h2>
            <p v-if="!p.doses.length" class="mt-2 text-muted">Ще нічого не списано.</p>
            <ul v-else class="mt-2 flex flex-col divide-y divide-line">
              <li v-for="d in p.doses" :key="d.id" class="flex items-start gap-3 py-2.5">
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate" :title="d.drug">{{ d.drug }}</span>
                  <span class="text-[13px] leading-[18px] text-muted">{{ formatWhen(d.at) }}, <span class="text-bp italic">{{ displayName(d.by) }}</span></span>
                </span>
                <span class="shrink-0 font-semibold tabular-nums">{{ d.quantity }}</span>
              </li>
            </ul>
            <p v-if="p.doseCount > p.doses.length" class="mt-1 text-[13px] text-muted">Останні {{ p.doses.length }} з {{ p.doseCount }}</p>
          </section>

          <section class="rounded-2xl border border-line px-5 py-4">
            <h2 class="text-lg font-semibold">Історія змін</h2>
            <p v-if="!p.changes.length" class="mt-2 text-muted">Змін ще не було.</p>
            <ul v-else class="mt-2 flex flex-col gap-3">
              <li v-for="(c, i) in p.changes" :key="i" class="flex min-w-0 flex-col">
                <span class="break-words">{{ c.text }}</span>
                <span class="text-[13px] leading-[18px] text-muted">{{ formatWhen(c.at) }}<template v-if="c.by">, {{ displayName(c.by) }}</template></span>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </div>

    <WardWriteOff v-model:open="writeOffOpen" :bed="boardBed" :room-name="p?.stay?.bed?.roomName ?? ''" @saved="refresh()" />
    <WardTransfer v-model:open="transferOpen" :stay="stayRef" @saved="refresh()" />
    <WardAdmit v-model:open="admitOpen" :history-no="p?.historyNo" @saved="refresh()" />
  </AppPage>
</template>
