<script setup lang="ts">
import type { PatientStatus } from '#shared/schemas/patients'
import type { PatientListRow } from '#shared/types/patients'
import { formatValue } from '#shared/fields/engine'
import type { Column } from '~/utils/table'

definePageMeta({ can: 'patients.view' })
useHead({ title: 'Пацієнти' })

const auth = useAuth()
const route = useRoute()
const status = ref<PatientStatus>((['in', 'out', 'all'] as const).find((s) => s === route.query['status']) ?? 'in')
watch(status, (value) => navigateTo({ query: { ...route.query, status: value === 'in' ? undefined : value } }, { replace: true }))
const search = ref('')
const admitOpen = ref(false)

const { data: rows, error } = await useFetch('/api/patients', { query: { status }, default: () => [] })

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? rows.value.filter((r) => `${r.name} ${r.historyNo}`.toLowerCase().includes(q)) : rows.value
})

const DAY = 86_400_000
const days = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : null)

const fieldDefs = useFieldDefs()
/** The clinic's fields marked "show in list" become columns (age, diagnosis…). */
const fieldColumns = computed<Column<PatientListRow>[]>(() => [
  ...fieldDefs.of('patient').filter((d) => d.showInList).map((d) => ({ key: `p.${d.key}`, label: d.label, width: d.type === 'computed' ? '104px' : undefined, value: (r: PatientListRow) => formatValue(d, r.fields), class: 'whitespace-nowrap' })),
  ...fieldDefs.of('admission').filter((d) => d.showInList).map((d) => ({ key: `a.${d.key}`, label: d.label, value: (r: PatientListRow) => formatValue(d, r.stayFields), class: 'truncate' })),
])

const all: Record<string, Column<PatientListRow>> = {
  patient: { key: 'patient', label: 'Пацієнт', value: (r) => r.name, class: 'font-semibold whitespace-nowrap' },
  history: { key: 'history', label: 'Історія', width: '96px', value: (r) => r.historyNo },
  bed: { key: 'bed', label: 'Ліжко', width: '84px', value: (r) => r.bed?.code ?? '—' },
  admitted: { key: 'admitted', label: 'Прийнято', width: '116px', value: (r) => (r.admittedAt ? formatDate(r.admittedAt) : '—') },
  days: { key: 'days', label: 'Днів', width: '64px', align: 'right', value: (r) => days(r.admittedAt) },
  discharged: { key: 'discharged', label: 'Завершено', width: '116px', value: (r) => (r.dischargedAt ? formatDate(r.dischargedAt) : '—') },
  status: { key: 'status', label: 'Статус', width: '200px' },
  dose: { key: 'dose', label: 'Остання списана доза', width: '230px' },
}
const columns = computed(() => {
  const pick = (keys: string[]) => keys.map((k) => all[k]!)
  if (status.value === 'in') return [...pick(['patient', 'history', 'bed']), ...fieldColumns.value, ...pick(['admitted', 'days', 'status', 'dose'])]
  if (status.value === 'out') return [...pick(['patient', 'history']), ...fieldColumns.value, ...pick(['admitted', 'discharged', 'status'])]
  return [...pick(['patient', 'history', 'bed']), ...fieldColumns.value, ...pick(['admitted', 'status'])]
})
</script>

<template>
  <AppPage title="Пацієнти">
    <template #actions>
      <UiSegmented
        v-model="status"
        label="Які пацієнти"
        :options="[{ value: 'in', label: 'На лікуванні' }, { value: 'out', label: 'Виписані' }, { value: 'all', label: 'Усі' }]"
      />
      <UiSearchInput v-model="search" label="Пошук пацієнта" placeholder="Прізвище або номер історії" class="w-full sm:w-72" />
      <UiButton v-if="auth.can('patients.move')" variant="primary" class="h-12" @click="admitOpen = true">Прийняти пацієнта</UiButton>
    </template>

    <UiAlert v-if="error">Не вдалося завантажити пацієнтів. Оновіть сторінку.</UiAlert>
    <UiDataTable
      v-else
      caption="Пацієнти"
      :columns="columns"
      :rows="filtered"
      :row-key="(r) => r.id"
      :row-to="(r) => `/patients/${r.id}`"
      :min-width="status === 'in' ? '1280px' : '960px'"
      :empty-text="search ? 'Нікого не знайдено. Перевірте прізвище або номер історії.' : status === 'out' ? 'Виписаних пацієнтів ще немає' : 'На лікуванні нікого немає'"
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
