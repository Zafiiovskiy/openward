<script setup lang="ts">
import { FOUND, personScore } from '#shared/utils/personMatch'
import type { PatientStatus } from '#shared/schemas/patients'
import type { PatientListRow } from '#shared/types/patients'
import { formatValue } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'
import type { Column, SortValue } from '~/utils/table'

definePageMeta({ can: 'patients.view' })
useHead({ title: () => t('ward.patients.title') })

const auth = useAuth()
const route = useRoute()
const status = ref<PatientStatus>((['in', 'out', 'all'] as const).find((s) => s === route.query['status']) ?? 'in')
watch(status, (value) => navigateTo({ query: { ...route.query, status: value === 'in' ? undefined : value } }, { replace: true }))
const search = ref('')
const admitOpen = ref(false)

const { data: rows, error } = await useFetch('/api/patients', { query: { status }, default: () => [] })

const filtered = computed(() => {
  // The same matching as find_patients: a name in any case or order, half typed, the history number or the bed.
  const q = search.value.trim()
  return q ? rows.value.filter((r) => personScore(q, { name: r.name, historyNo: r.historyNo, beds: r.bed ? [r.bed.code, r.bed.label] : [] }) >= FOUND) : rows.value
})

const DAY = 86_400_000
const days = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : null)

const fieldDefs = useFieldDefs()
/** Numbers and dates sort by the value itself; everything else by the words shown. */
const rawSort = (d: FieldDef, values: (r: PatientListRow) => FieldValues) => (r: PatientListRow): SortValue => {
  const v = values(r)[d.key]
  if ((d.type === 'number' && typeof v === 'number') || (d.type === 'date' && typeof v === 'string')) return v
  return formatValue(d, values(r))
}
/** The clinic's fields marked "show in list" become columns (age, diagnosis…). */
const fieldColumns = computed<Column<PatientListRow>[]>(() => [
  ...fieldDefs.of('patient').filter((d) => d.showInList).map((d) => ({ key: `p.${d.key}`, label: d.label, width: d.type === 'computed' ? '104px' : undefined, value: (r: PatientListRow) => formatValue(d, r.fields), sort: rawSort(d, (r: PatientListRow) => r.fields), class: 'whitespace-nowrap' })),
  ...fieldDefs.of('admission').filter((d) => d.showInList).map((d) => ({ key: `a.${d.key}`, label: d.label, value: (r: PatientListRow) => formatValue(d, r.stayFields), sort: rawSort(d, (r: PatientListRow) => r.stayFields), class: 'truncate' })),
])

const all = (): Record<string, Column<PatientListRow>> => ({
  patient: { key: 'patient', label: t('ward.patients.columns.patient'), value: (r) => r.name, class: 'font-semibold whitespace-nowrap' },
  history: { key: 'history', label: t('ward.patients.columns.history'), width: '96px', value: (r) => r.historyNo },
  bed: { key: 'bed', label: t('ward.patients.columns.bed'), width: '84px', value: (r) => r.bed?.code ?? '—' },
  admitted: { key: 'admitted', label: t('ward.patients.columns.admitted'), width: '116px', value: (r) => (r.admittedAt ? formatDate(r.admittedAt) : '—'), sort: (r) => r.admittedAt },
  days: { key: 'days', label: t('ward.patients.columns.days'), width: '64px', align: 'right', value: (r) => days(r.admittedAt) },
  discharged: { key: 'discharged', label: t('ward.patients.columns.discharged'), width: '116px', value: (r) => (r.dischargedAt ? formatDate(r.dischargedAt) : '—'), sort: (r) => r.dischargedAt },
  status: { key: 'status', label: t('ward.patients.columns.status'), width: '200px', sort: (r) => r.status?.label },
  dose: { key: 'dose', label: t('ward.patients.columns.dose'), width: '230px', sort: (r) => r.lastDose?.at },
})
const columns = computed(() => {
  const byKey = all()
  const pick = (keys: string[]) => keys.map((k) => byKey[k]!)
  if (status.value === 'in') return [...pick(['patient', 'history', 'bed']), ...fieldColumns.value, ...pick(['admitted', 'days', 'status', 'dose'])]
  if (status.value === 'out') return [...pick(['patient', 'history']), ...fieldColumns.value, ...pick(['admitted', 'discharged', 'status'])]
  return [...pick(['patient', 'history', 'bed']), ...fieldColumns.value, ...pick(['admitted', 'status'])]
})
</script>

<template>
  <AppPage :title="t('ward.patients.title')">
    <template #actions>
      <UiSegmented
        v-model="status"
        :label="t('ward.patients.which')"
        :options="[{ value: 'in', label: t('ward.patients.filters.in') }, { value: 'out', label: t('ward.patients.filters.out') }, { value: 'all', label: t('ward.patients.filters.all') }]"
      />
      <UiSearchInput v-model="search" :label="t('ward.beds.search')" :placeholder="t('ward.beds.searchPlaceholder')" class="w-full sm:w-72" />
      <UiButton v-if="auth.can('patients.move')" variant="primary" class="h-12" @click="admitOpen = true">{{ t('ward.patients.admit') }}</UiButton>
    </template>

    <UiAlert v-if="error">{{ t('ward.patients.loadError') }}</UiAlert>
    <UiDataTable
      v-else
      :caption="t('ward.patients.title')"
      :columns="columns"
      :rows="filtered"
      :row-key="(r) => r.id"
      :row-to="(r) => `/patients/${r.id}`"
      :min-width="status === 'in' ? '1280px' : '960px'"
      :empty-text="t(search ? 'ward.patients.emptySearch' : status === 'out' ? 'ward.patients.emptyOut' : 'ward.patients.emptyIn')"
    >
      <template #cell-status="{ row }">
        <UiBadge v-if="row.status" :tone="row.status.tone">{{ row.status.label }}</UiBadge>
      </template>
      <template #cell-dose="{ row }">
        <span v-if="row.lastDose" class="flex min-w-0 flex-col">
          <span class="truncate" :title="`${row.lastDose.drug}, ${row.lastDose.quantity}`">{{ row.lastDose.drug }}, {{ row.lastDose.quantity }}</span>
          <span class="text-[13px] leading-[18px] text-muted">{{ formatWhen(row.lastDose.at) }}</span>
        </span>
        <span v-else class="text-muted">—</span>
      </template>
    </UiDataTable>

    <WardAdmit v-model:open="admitOpen" @saved="(id) => navigateTo(`/patients/${id}`)" />
  </AppPage>
</template>
