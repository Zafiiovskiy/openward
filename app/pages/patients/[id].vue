<script setup lang="ts">
import { formatValue, sections } from '#shared/fields/engine'
import type { FieldDef } from '#shared/fields/types'
import type { BoardBed } from '#shared/types/board'
import type { PatientDetail } from '#shared/types/patients'
import { bedState } from '#shared/utils/beds'
import { fullName, shortName } from '#shared/utils/names'
import type { StayRef } from '~/composables/usePatientActions'
import { stayDays } from '#shared/utils/dates'

definePageMeta({ can: 'patients.view' })

const route = useRoute()
const auth = useAuth()
const fieldDefs = useFieldDefs()
const { statusItems } = usePatientActions()
const id = computed(() => String(route.params['id']))
// Typed explicitly: on a path built at run time Nuxt serializes branded ids into objects.
const { data: p, error, refresh } = await useFetch<PatientDetail>(() => `/api/patients/${id.value}`)
useHead({ title: () => (p.value ? fullName(p.value.lastName, p.value.firstName) : t('ward.patient.title')) })

const problem = ref('')
const onWard = computed(() => Boolean(p.value?.stay && !p.value.stay.dischargedAt))
/** Surname, first name and, if the clinic records it, the patronymic: the full name lives here. */
const nameWithPatronymic = computed(() => (p.value ? [p.value.lastName, p.value.firstName, p.value.fields['patronymic']].filter((x) => typeof x === 'string' && x).join(' ') : ''))
const shortFull = computed(() => (p.value ? fullName(p.value.lastName, p.value.firstName) : ''))
const listFields = (defs: FieldDef[], values: Record<string, unknown>) =>
  defs.filter((d) => d.showInList).map((d) => formatValue(d, values as never)).filter((v) => v !== '—')
const metaLine = computed(() => (p.value
  ? [t('ward.patient.historyNo', { number: p.value.historyNo }), ...listFields(fieldDefs.of('patient'), p.value.fields), onWard.value && p.value.stay?.bed?.label].filter(Boolean).join(', ')
  : ''))
const daysOnWard = computed(() => {
  const stay = p.value?.stay
  return stay ? stayDays(stay.admittedAt, stay.dischargedAt) : null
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
    id: stay.bed.id, number: stay.bed.number, state: bedState({ inUse: true, occupied: true, look: stay.status?.look }), admissionId: stay.id, status: stay.status, place: null,
    patient: { id: p.value.id, shortName: shortName(p.value.lastName, p.value.firstName), fullName: shortFull.value, historyNo: p.value.historyNo },
  }
})
const nextStatuses = computed(() => (stayRef.value && p.value?.stay
  ? statusItems(stayRef.value, p.value.stay.next, async (result) => {
      problem.value = result.error ?? ''
      if (result.done) await refresh()
    })
  : []))

/* ---- sections ---- */
/** The built-in sections as fields store them (data: the templates' Ukrainian names), shown in the reader's language. */
const MAIN_SECTION = 'Основні дані'
const STAY_SECTION = 'Перебування'
const isMain = (title: string) => title === MAIN_SECTION || title === t('ward.patient.sections.main')
const isStay = (title: string) => title === STAY_SECTION || title === t('ward.patient.sections.stay')
const sectionTitle = (title: string) => (isMain(title) ? t('ward.patient.sections.main') : isStay(title) ? t('ward.patient.sections.stay') : title)
const patientSections = computed(() => {
  const list = sections(fieldDefs.of('patient'))
  return list.some((s) => isMain(s.title)) ? list : [{ title: MAIN_SECTION, defs: [] }, ...list]
})
const staySections = computed(() => {
  const list = sections(fieldDefs.of('admission'))
  return list.some((s) => isStay(s.title)) ? list : [{ title: STAY_SECTION, defs: [] }, ...list]
})
const stayItems = computed(() => {
  const s = p.value?.stay
  if (!s) return []
  return [
    { label: t('ward.patient.bed'), value: s.bed?.label },
    { label: t('ward.patient.admitted'), value: formatDate(s.admittedAt), note: daysOnWard.value !== null ? t('ward.patient.days', { count: daysOnWard.value }) : undefined },
    ...(s.dischargedAt ? [{ label: t('ward.patient.discharged'), value: formatDate(s.dischargedAt) }] : []),
    { label: t('ward.patient.status'), value: s.status?.label },
  ]
})
const hasCustom = computed(() => fieldDefs.of('patient').length + fieldDefs.of('admission').length > 0)

const savePatient = (body: { columns: Record<string, string>; fields: Record<string, unknown> }) =>
  $fetch<{ message: string }>(`/api/patients/${id.value}`, { method: 'PATCH', body: { ...body.columns, fields: body.fields } }).then(async (r) => { await refresh(); return r })
const saveStay = (body: { fields: Record<string, unknown> }) =>
  $fetch<{ message: string }>(`/api/admissions/${p.value!.stay!.id}`, { method: 'PATCH', body: { fields: body.fields } }).then(async (r) => { await refresh(); return r })
</script>

<template>
  <AppPage :title="nameWithPatronymic || t('ward.patient.title')" :back="{ to: '/patients', label: t('ward.patients.title') }">
    <template v-if="p" #subtitle>
      <span>{{ metaLine }}</span>
      <UiBadge v-if="p.stay?.status && !p.stay.status.initial" :tone="p.stay.status.tone">{{ p.stay.status.label }}</UiBadge>
    </template>
    <template v-if="p" #actions>
      <div v-if="onWard" class="flex flex-wrap gap-3">
        <UiButton v-if="auth.can('patients.move')" class="h-12" @click="transferOpen = true">{{ t('ward.transferAction') }}</UiButton>
        <UiMenu v-if="auth.can('patients.move') && nextStatuses.length" :text="t('ward.patient.changeStatus')" :label="t('ward.patient.changeStatusFor', { name: shortFull })" :items="nextStatuses" />
        <UiButton v-if="auth.can('administrations.write')" variant="primary" class="h-12" @click="writeOffOpen = true">{{ t('ward.patient.writeOff') }}</UiButton>
      </div>
      <UiButton v-else-if="auth.can('patients.move')" variant="primary" class="h-12" @click="admitOpen = true">{{ t('ward.patient.readmit') }}</UiButton>
    </template>

    <UiAlert v-if="error">{{ t(error.statusCode === 404 ? 'ward.patient.notFound' : 'ward.patient.loadError') }}</UiAlert>

    <div v-else-if="p" class="flex flex-col gap-5">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div class="flex min-w-0 flex-col gap-5">
          <FieldsSection
            v-for="s in patientSections"
            :key="`p-${s.title}`"
            :title="sectionTitle(s.title)"
            :defs="s.defs"
            :values="p.fields"
            :columns="isMain(s.title) ? [{ key: 'lastName', label: t('ward.patient.lastName'), value: p.lastName }, { key: 'firstName', label: t('ward.patient.firstName'), value: p.firstName }] : []"
            :readonly="isMain(s.title) ? [{ label: t('ward.patient.historyNumber'), value: p.historyNo }] : []"
            :can-edit="auth.can('patients.edit')"
            :save="savePatient"
          >
            <template v-if="isMain(s.title)" #note>
              <p class="text-[13px] leading-[18px] text-muted">{{ t('ward.patient.historyNoFixed') }}</p>
            </template>
          </FieldsSection>

          <template v-if="p.stay">
            <FieldsSection
              v-for="s in staySections"
              :key="`a-${s.title}`"
              :title="isStay(s.title) && !onWard ? t('ward.patient.sections.lastStay') : sectionTitle(s.title)"
              :defs="s.defs"
              :values="p.stay.fields"
              :readonly="isStay(s.title) ? stayItems : []"
              :can-edit="onWard && auth.can('patients.edit')"
              :save="saveStay"
            />
          </template>

          <section v-if="!hasCustom" class="rounded-2xl border border-dashed border-line-strong px-5 py-5 sm:px-6">
            <h2 class="text-xl leading-7 font-semibold">{{ t('ward.patient.wardFields.title') }}</h2>
            <p class="mt-1 max-w-[60ch] text-muted">
              {{ t('ward.patient.wardFields.text') }}
              <NuxtLink v-if="auth.can('fields.manage')" to="/settings/fields" class="font-medium text-bp">{{ t('ward.patient.wardFields.link') }}</NuxtLink>
            </p>
          </section>
        </div>

        <aside class="flex min-w-0 flex-col gap-5" :aria-label="t('ward.patient.aside')">
          <section class="rounded-2xl border border-line px-5 py-4">
            <h2 class="text-lg font-semibold">{{ t('ward.patient.events') }}</h2>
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
            <h2 class="text-lg font-semibold">{{ t('ward.patient.doses') }}</h2>
            <p v-if="!p.doses.length" class="mt-2 text-muted">{{ t('ward.patient.noDoses') }}</p>
            <ul v-else class="mt-2 flex flex-col divide-y divide-line">
              <li v-for="d in p.doses" :key="d.id" class="flex items-start gap-3 py-2.5">
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate" :title="d.drug">{{ d.drug }}</span>
                  <span class="text-[13px] leading-[18px] text-muted">{{ formatWhen(d.at) }}, <span class="text-bp italic">{{ displayName(d.by) }}</span></span>
                </span>
                <span class="shrink-0 font-semibold tabular-nums">{{ d.quantity }}</span>
              </li>
            </ul>
            <p v-if="p.doseCount > p.doses.length" class="mt-1 text-[13px] text-muted">{{ t('ward.patient.dosesShown', { shown: p.doses.length, total: p.doseCount }) }}</p>
          </section>

          <section class="rounded-2xl border border-line px-5 py-4">
            <h2 class="text-lg font-semibold">{{ t('ward.patient.changes') }}</h2>
            <p v-if="!p.changes.length" class="mt-2 text-muted">{{ t('ward.patient.noChanges') }}</p>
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
