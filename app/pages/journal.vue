<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import type { JournalRow } from '#shared/types/administrations'
import { localDate } from '#shared/utils/dates'
import { pluralUk } from '#shared/utils/plural'

definePageMeta({ can: 'journal.view' })
useHead({ title: 'Журнал списань' })

/** The write-off journal, one day at a time, in the paper journal's columns. */
const today = localDate()
const date = ref(today)
const search = ref('')
const { data: rows, error } = await useFetch('/api/journal', { query: { date }, default: () => [] })

const shift = (days: number) => {
  const d = new Date(`${date.value}T12:00:00`)
  d.setDate(d.getDate() + days)
  date.value = localDate(d)
}
const dayLabel = computed(() => {
  const [y, m, d] = date.value.split('-')
  const label = `${d}.${m}.${y}`
  if (date.value === today) return `Сьогодні, ${label}`
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return date.value === localDate(yesterday) ? `Вчора, ${label}` : label
})

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? rows.value.filter((r) => `${r.patientName} ${r.historyNo} ${r.drug}`.toLowerCase().includes(q)) : rows.value
})

const time = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const lateNote = (r: JournalRow) => (Math.abs(Date.parse(r.recordedAt) - Date.parse(r.givenAt)) > 60_000 ? `запис ${time(r.recordedAt)}` : '')

const columns = defineColumns<JournalRow>([
  { key: 'time', label: 'Час', width: '96px' },
  { key: 'patient', label: 'Пацієнт' },
  { key: 'history', label: 'Історія', width: '96px', value: (r) => r.historyNo },
  { key: 'drug', label: 'Препарат' },
  { key: 'quantity', label: 'Кількість', width: '110px', align: 'right', value: (r) => `${r.quantity} ${r.unit}`, class: 'font-semibold' },
  { key: 'signed', label: 'Підпис', width: '200px' },
])
</script>

<template>
  <AppPage title="Журнал списань">
    <template #actions>
      <UiSearchInput v-model="search" label="Пошук у журналі" placeholder="Пацієнт, історія або препарат" class="w-full sm:w-80" />
    </template>

    <div class="flex flex-col gap-4">
      <div role="group" aria-label="День" class="flex flex-wrap items-center gap-2">
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Попередній день" @click="shift(-1)">
          <ChevronLeft :size="20" :stroke-width="1.75" aria-hidden="true" />
        </UiButton>
        <span class="min-w-48 text-center text-[17px] font-semibold tabular-nums" aria-live="polite">{{ dayLabel }}</span>
        <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Наступний день" :disabled="date >= today" @click="shift(1)">
          <ChevronRight :size="20" :stroke-width="1.75" aria-hidden="true" />
        </UiButton>
        <UiButton v-if="date !== today" variant="quiet" size="sm" class="h-11" @click="date = today">Сьогодні</UiButton>
        <span class="ml-auto text-[15px] text-muted">{{ filtered.length }} {{ pluralUk(filtered.length, ['запис', 'записи', 'записів']) }}</span>
      </div>

      <UiAlert v-if="error">Не вдалося завантажити журнал. Оновіть сторінку.</UiAlert>
      <UiDataTable
        v-else
        caption="Журнал списань"
        :columns="columns"
        :rows="filtered"
        :row-key="(r) => r.id"
        min-width="860px"
        :empty-text="search ? 'Нічого не знайдено' : 'За цей день записів немає'"
      >
        <template #cell-time="{ row }">
          <span class="flex flex-col"><span>{{ time(row.givenAt) }}</span><span class="text-[13px] leading-[18px] text-muted">{{ lateNote(row) }}</span></span>
        </template>
        <template #cell-patient="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-semibold" :title="row.patientName">{{ row.patientName }}</span>
            <span class="text-[13px] leading-[18px] text-muted">ліжко {{ row.bed }}</span>
          </span>
        </template>
        <template #cell-drug="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate" :title="row.drug">{{ row.drug }} <UiBadge v-if="row.controlled" tone="marigold">наркотичний</UiBadge></span>
            <span class="truncate text-[13px] leading-[18px] text-muted" :title="row.drugDetail">{{ row.drugDetail }}</span>
          </span>
        </template>
        <template #cell-signed="{ row }">
          <span class="truncate text-bp italic" :title="row.signedBy">{{ displayName(row.signedBy) }}</span>
        </template>
      </UiDataTable>
    </div>
  </AppPage>
</template>
