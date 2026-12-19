<script setup lang="ts">
import type { PatientStatus } from '#shared/schemas/patients'
import type { PatientListRow } from '#shared/types/patients'
import { ageYears } from '#shared/utils/dates'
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

const all: Record<string, Column<PatientListRow>> = {
  patient: { key: 'patient', label: 'Пацієнт', value: (r) => r.name, class: 'font-semibold' },
  age: { key: 'age', label: 'Вік', width: '72px', value: (r) => (r.birthDate ? `${ageYears(r.birthDate)} р.` : '—') },
  history: { key: 'history', label: 'Історія', width: '96px', value: (r) => r.historyNo },
  bed: { key: 'bed', label: 'Ліжко', width: '84px', value: (r) => r.bed?.code ?? '—' },
  admitted: { key: 'admitted', label: 'Прийнято', width: '116px', value: (r) => (r.admittedAt ? formatDate(r.admittedAt) : '—') },
  days: { key: 'days', label: 'Днів', width: '64px', align: 'right', value: (r) => days(r.admittedAt) },
  discharged: { key: 'discharged', label: 'Виписано', width: '116px', value: (r) => (r.dischargedAt ? formatDate(r.dischargedAt) : '—') },
  state: { key: 'state', label: 'Стан', width: '170px' },
  dose: { key: 'dose', label: 'Остання списана доза', width: '240px' },
}
const columns = computed(() => {
  const keys = status.value === 'in'
    ? ['patient', 'age', 'history', 'bed', 'admitted', 'days', 'state', 'dose']
    : status.value === 'out' ? ['patient', 'age', 'history', 'admitted', 'discharged'] : ['patient', 'age', 'history', 'bed', 'admitted', 'state']
  return keys.map((k) => all[k]!)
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
      :min-width="status === 'in' ? '1040px' : '720px'"
      :empty-text="search ? 'Нікого не знайдено. Перевірте прізвище або номер історії.' : status === 'out' ? 'Виписаних пацієнтів ще немає' : 'На лікуванні нікого немає'"
    >
      <template #cell-state="{ row }">
        <UiBadge :tone="PATIENT_STATE_TONE[row.state]">{{ PATIENT_STATE_LABEL[row.state] }}</UiBadge>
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
