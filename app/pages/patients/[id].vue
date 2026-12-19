<script setup lang="ts">
import { formatValue, sections } from '#shared/fields/engine'
import type { FieldDef } from '#shared/fields/types'
import type { BoardBed } from '#shared/types/board'
import type { PatientDetail } from '#shared/types/patients'
import { pluralUk } from '#shared/utils/plural'
import type { StayRef } from '~/composables/usePatientActions'

definePageMeta({ can: 'patients.view' })

const route = useRoute()
const auth = useAuth()
const fieldDefs = useFieldDefs()
const { statusItems } = usePatientActions()
const id = computed(() => String(route.params['id']))
// Typed explicitly: on a path built at run time Nuxt serializes branded ids into objects.
const { data: p, error, refresh } = await useFetch<PatientDetail>(() => `/api/patients/${id.value}`)
useHead({ title: () => (p.value ? `${p.value.lastName} ${p.value.firstName}` : 'Пацієнт') })

const problem = ref('')
const onWard = computed(() => Boolean(p.value?.stay && !p.value.stay.dischargedAt))
/** Surname, first name and, if the clinic records it, the patronymic: the full name lives here. */
const fullName = computed(() => (p.value ? [p.value.lastName, p.value.firstName, p.value.fields['patronymic']].filter((x) => typeof x === 'string' && x).join(' ') : ''))
const shortFull = computed(() => (p.value ? `${p.value.lastName} ${p.value.firstName}` : ''))
const listFields = (defs: FieldDef[], values: Record<string, unknown>) =>
  defs.filter((d) => d.showInList).map((d) => formatValue(d, values as never)).filter((v) => v !== '—')
const metaLine = computed(() => (p.value
  ? [`Історія ${p.value.historyNo}`, ...listFields(fieldDefs.of('patient'), p.value.fields), onWard.value && p.value.stay?.bed?.label].filter(Boolean).join(', ')
  : ''))
const stayDays = computed(() => {
  const stay = p.value?.stay
  if (!stay) return null
  const end = stay.dischargedAt ? Date.parse(stay.dischargedAt) : Date.now()
  return Math.max(0, Math.floor((end - Date.parse(stay.admittedAt)) / 86_400_000))
})

/* ---- actions ---- */
const writeOffOpen = ref(false)
const transferOpen = ref(false)
const admitOpen = ref(false)
const stayRef = computed<StayRef | null>(() => (onWard.value && p.value?.stay?.bed ? { admissionId: p.value.stay.id, name: shortFull.value, bedLabel: p.value.stay.bed.label } : null))
const boardBed = computed<BoardBed | null>(() => {
  const stay = p.value?.stay
  if (!p.value || !stay?.bed || !onWard.value) return null
  return {
    id: stay.bed.id, number: stay.bed.number, state: stay.status?.look ?? 'occupied', admissionId: stay.id, status: stay.status, place: null,
    patient: { id: p.value.id, shortName: `${p.value.lastName} ${p.value.firstName.charAt(0)}.`, fullName: shortFull.value, historyNo: p.value.historyNo },
  }
})
const nextStatuses = computed(() => (stayRef.value && p.value?.stay
  ? statusItems(stayRef.value, p.value.stay.next, async (result) => {
      problem.value = result.error ?? ''
      if (result.done) await refresh()
    })
  : []))

/* ---- sections ---- */
const patientSections = computed(() => {
  const list = sections(fieldDefs.of('patient'))
  return list.some((s) => s.title === 'Основні дані') ? list : [{ title: 'Основні дані', defs: [] }, ...list]
})
const staySections = computed(() => {
  const list = sections(fieldDefs.of('admission'))
  return list.some((s) => s.title === 'Перебування') ? list : [{ title: 'Перебування', defs: [] }, ...list]
})
const stayItems = computed(() => {
  const s = p.value?.stay
  if (!s) return []
  return [
    { label: 'Ліжко', value: s.bed?.label },
    { label: 'Прийнято', value: formatDate(s.admittedAt), note: stayDays.value !== null ? `${stayDays.value} ${pluralUk(stayDays.value, ['день', 'дні', 'днів'])}` : undefined },
    ...(s.dischargedAt ? [{ label: 'Завершено', value: formatDate(s.dischargedAt) }] : []),
    { label: 'Статус', value: s.status?.label },
  ]
})
const hasCustom = computed(() => fieldDefs.of('patient').length + fieldDefs.of('admission').length > 0)

const savePatient = (body: { columns: Record<string, string>; fields: Record<string, unknown> }) =>
  $fetch<{ message: string }>(`/api/patients/${id.value}`, { method: 'PATCH', body: { ...body.columns, fields: body.fields } }).then(async (r) => { await refresh(); return r })
const saveStay = (body: { fields: Record<string, unknown> }) =>
  $fetch<{ message: string }>(`/api/admissions/${p.value!.stay!.id}`, { method: 'PATCH', body: { fields: body.fields } }).then(async (r) => { await refresh(); return r })
</script>

<template>
  <AppPage :title="fullName || 'Пацієнт'" :back="{ to: '/patients', label: 'Пацієнти' }">
    <template v-if="p" #subtitle>
      <span>{{ metaLine }}</span>
      <UiBadge v-if="p.stay?.status && !p.stay.status.initial" :tone="p.stay.status.tone">{{ p.stay.status.label }}</UiBadge>
    </template>
    <template v-if="p" #actions>
      <div v-if="onWard" class="flex flex-wrap gap-3">
        <UiButton v-if="auth.can('patients.move')" class="h-12" @click="transferOpen = true">Перевести</UiButton>
        <UiMenu v-if="auth.can('patients.move') && nextStatuses.length" text="Змінити статус" :label="`Змінити статус: ${shortFull}`" :items="nextStatuses" />
        <UiButton v-if="auth.can('administrations.write')" variant="primary" class="h-12" @click="writeOffOpen = true">Списати препарат</UiButton>
      </div>
      <UiButton v-else-if="auth.can('patients.move')" variant="primary" class="h-12" @click="admitOpen = true">Прийняти знову</UiButton>
    </template>

    <UiAlert v-if="error">{{ error.statusCode === 404 ? 'Такого пацієнта немає. Можливо, посилання застаріло.' : 'Не вдалося завантажити картку. Оновіть сторінку.' }}</UiAlert>

    <div v-else-if="p" class="flex flex-col gap-5">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div class="flex min-w-0 flex-col gap-5">
          <FieldsSection
            v-for="s in patientSections"
            :key="`p-${s.title}`"
            :title="s.title"
            :defs="s.defs"
            :values="p.fields"
            :columns="s.title === 'Основні дані' ? [{ key: 'lastName', label: 'Прізвище', value: p.lastName }, { key: 'firstName', label: 'Ім’я', value: p.firstName }] : []"
            :readonly="s.title === 'Основні дані' ? [{ label: 'Номер історії', value: p.historyNo }] : []"
            :can-edit="auth.can('patients.edit')"
            :save="savePatient"
          >
            <template v-if="s.title === 'Основні дані'" #note>
              <p class="text-[13px] leading-[18px] text-muted">Номер історії не змінюється.</p>
            </template>
          </FieldsSection>

          <template v-if="p.stay">
            <FieldsSection
              v-for="s in staySections"
              :key="`a-${s.title}`"
              :title="s.title === 'Перебування' && !onWard ? 'Останнє перебування' : s.title"
              :defs="s.defs"
              :values="p.stay.fields"
              :readonly="s.title === 'Перебування' ? stayItems : []"
              :can-edit="onWard && auth.can('patients.edit')"
              :save="saveStay"
            />
          </template>

          <section v-if="!hasCustom" class="rounded-2xl border border-dashed border-line-strong px-5 py-5 sm:px-6">
            <h2 class="text-xl leading-7 font-semibold">Поля відділення</h2>
            <p class="mt-1 max-w-[60ch] text-muted">
              Діагноз, вага, алергії та інші поля з’являться тут, коли їх налаштують.
              <NuxtLink v-if="auth.can('fields.manage')" to="/settings/fields" class="font-medium text-bp">Налаштувати поля</NuxtLink>
            </p>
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
