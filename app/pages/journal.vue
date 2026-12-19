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
const auth = useAuth()
const print = () => window.print()
const { data: rows, error, refresh } = await useFetch('/api/journal', { query: { date }, default: () => [] })
type Tab = 'all' | 'controlled' | 'corrections'
const tab = ref<Tab>('all')
const correctOpen = ref(false)
const correcting = ref<JournalRow | null>(null)

/** Each correction right under the line it corrects, as in the paper journal. */
const ordered = computed(() => {
  const list = rows.value as JournalRow[]
  const byOriginal = new Map(list.filter((r) => r.correctsId).map((r) => [r.correctsId!, r]))
  const out: JournalRow[] = []
  for (const r of list.filter((x) => !x.correctsId)) {
    out.push(r)
    for (let next = byOriginal.get(r.id); next; next = byOriginal.get(next.id)) out.push(next)
  }
  for (const r of list) if (!out.includes(r)) out.push(r)
  return out
})

/** One's own lines for a day; anyone's with the correction permission. Corrected lines are final. */
const canCorrect = (r: JournalRow) => !r.correctedAt && auth.can('administrations.write')
  && (auth.can('administrations.correct') || (r.givenById === auth.user.value?.id && Date.now() - Date.parse(r.recordedAt) < 86_400_000))
function correct(r: JournalRow) {
  correcting.value = r
  correctOpen.value = true
}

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
  return ordered.value
    .filter((r) => (tab.value === 'controlled' ? r.controlled : tab.value === 'corrections' ? Boolean(r.correctsId || r.correctedAt) : true))
    .filter((r) => !q || `${r.patientName} ${r.historyNo} ${r.drug}`.toLowerCase().includes(q))
})
const counts = computed(() => ({
  all: ordered.value.length,
  controlled: ordered.value.filter((r) => r.controlled).length,
  corrections: ordered.value.filter((r) => r.correctsId).length,
}))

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
  { key: 'signed', label: 'Підпис', width: '190px' },
  { key: 'action', label: 'Дії', width: '130px', srOnly: true, align: 'right' },
])
</script>

<template>
  <AppPage title="Журнал списань" :print-header="false">
    <template #actions>
      <UiSegmented
        v-model="tab"
        label="Які записи"
        :options="[{ value: 'all', label: 'Усі', count: counts.all }, { value: 'controlled', label: 'Наркотичні', count: counts.controlled }, { value: 'corrections', label: 'Виправлення', count: counts.corrections }]"
      />
      <UiSearchInput v-model="search" label="Пошук у журналі" placeholder="Пацієнт, історія або препарат" class="w-full sm:w-80" />
      <UiButton class="h-12" @click="print">{{ tab === 'controlled' ? 'Друкувати журнал наркотичних' : 'Друкувати журнал' }}</UiButton>
    </template>

    <JournalPrint :rows="tab === 'corrections' ? ordered : filtered" :date="date" :controlled-only="tab === 'controlled'" />
    <div class="flex flex-col gap-4 print:hidden">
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
        :row-class="(r) => (r.correctsId ? 'bg-bp-soft' : r.correctedAt ? 'text-muted' : undefined)"
        min-width="980px"
        :empty-text="search ? 'Нічого не знайдено' : tab === 'corrections' ? 'За цей день виправлень немає' : 'За цей день записів немає'"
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
            <span class="flex min-w-0 items-center gap-2">
              <UiBadge v-if="row.correctsId" tone="ballpoint">виправлення</UiBadge>
              <span class="truncate" :class="row.correctedAt && 'line-through'" :title="row.drug">{{ row.drug }}</span>
              <UiBadge v-if="row.controlled" tone="marigold">наркотичний</UiBadge>
            </span>
            <span v-if="row.original" class="line-clamp-2 text-[13px] leading-[18px]" :title="row.reason ?? ''">
              Запис {{ time(row.original.recordedAt) }}: {{ row.quantity }} {{ row.unit }} замість {{ row.original.quantity }}. {{ row.reason }}
            </span>
            <span v-else-if="row.correctedAt" class="text-[13px] leading-[18px]">Виправлено о {{ time(row.correctedAt) }}</span>
            <span v-else class="truncate text-[13px] leading-[18px] text-muted" :title="row.drugDetail">{{ row.drugDetail }}</span>
          </span>
        </template>
        <template #cell-quantity="{ row }">
          <span class="font-semibold whitespace-nowrap" :class="row.correctedAt && 'line-through'">{{ row.quantity }} {{ row.unit }}</span>
        </template>
        <template #cell-action="{ row }">
          <UiButton v-if="canCorrect(row)" size="sm" variant="quiet" :aria-label="`Виправити запис ${time(row.givenAt)}, ${row.patientName}, ${row.drug}`" @click="correct(row)">Виправити</UiButton>
        </template>
        <template #cell-signed="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-bp italic" :title="row.signedBy">{{ displayName(row.signedBy) }}</span>
            <span v-if="row.witness" class="truncate text-[13px] leading-[18px] text-muted" :title="`Свідок: ${row.witness}`">свідок: {{ displayName(row.witness) }}</span>
          </span>
        </template>
      </UiDataTable>
    </div>
    <JournalCorrect v-model:open="correctOpen" :row="correcting" @saved="refresh()" />
  </AppPage>
</template>
