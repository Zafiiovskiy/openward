<script setup lang="ts">
import type { JournalRow } from '#shared/types/administrations'
import { localDate } from '#shared/utils/dates'
import { unitText } from '#shared/utils/plural'

definePageMeta({ can: 'journal.view' })
useHead({ title: () => t('ward.journal.title') })

/** The write-off journal, one day at a time, in the paper journal's columns. */
const date = ref(localDate())
const search = ref('')
const auth = useAuth()
const print = () => window.print()
const { data: rows, error, refresh } = await useFetch('/api/journal', { query: { date }, default: () => [] })
type Tab = 'all' | 'corrections'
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

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return ordered.value
    .filter((r) => (tab.value === 'corrections' ? Boolean(r.correctsId || r.correctedAt) : true))
    .filter((r) => !q || `${r.patientName} ${r.historyNo} ${r.drug}`.toLowerCase().includes(q))
})
const counts = computed(() => ({
  all: ordered.value.length,
  corrections: ordered.value.filter((r) => r.correctsId).length,
}))

const time = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const lateNote = (r: JournalRow) => (Math.abs(Date.parse(r.recordedAt) - Date.parse(r.givenAt)) > 60_000 ? t('ward.journal.recordedAt', { time: time(r.recordedAt) }) : '')
/** "2 амп.": a journal line's quantity in its unit. */
const amount = (quantity: number, unit: string) => `${quantity} ${unitText(unit)}`

const columns = computed(() => defineColumns<JournalRow>([
  { key: 'time', label: t('ward.journal.columns.time'), width: '96px', sort: (r) => r.givenAt },
  { key: 'patient', label: t('ward.journal.columns.patient'), sort: (r) => r.patientName },
  { key: 'history', label: t('ward.journal.columns.history'), width: '96px', value: (r) => r.historyNo },
  { key: 'drug', label: t('ward.journal.columns.drug'), sort: (r) => r.drug },
  { key: 'quantity', label: t('ward.journal.columns.quantity'), width: '110px', align: 'right', value: (r) => amount(r.quantity, r.unit), sort: (r) => r.quantity, class: 'font-semibold' },
  { key: 'signed', label: t('ward.journal.columns.signed'), width: '190px', sort: (r) => displayName(r.signedBy) },
  { key: 'action', label: t('ward.journal.columns.actions'), width: '130px', srOnly: true, align: 'right' },
]))
</script>

<template>
  <AppPage :title="t('ward.journal.title')" :print-header="false">
    <template #actions>
      <UiSegmented
        v-model="tab"
        :label="t('ward.journal.which')"
        :options="[{ value: 'all', label: t('ward.journal.tabs.all'), count: counts.all }, { value: 'corrections', label: t('ward.journal.tabs.corrections'), count: counts.corrections }]"
      />
      <UiSearchInput v-model="search" :label="t('ward.journal.search')" :placeholder="t('ward.journal.searchPlaceholder')" class="w-full sm:w-80" />
      <UiButton class="h-12" @click="print">{{ t('ward.journal.print') }}</UiButton>
    </template>

    <JournalPrint :rows="ordered" :date="date" />
    <div class="flex flex-col gap-4 print:hidden">
      <UiDayStepper v-model="date">
          <span class="ml-auto text-[15px] text-muted">{{ t('ward.journal.count', { count: filtered.length }) }}</span>
      </UiDayStepper>

      <UiAlert v-if="error">{{ t('ward.journal.loadError') }}</UiAlert>
      <UiDataTable
        v-else
        :caption="t('ward.journal.title')"
        :columns="columns"
        :rows="filtered"
        :row-key="(r) => r.id"
        :row-class="(r) => (r.correctsId ? 'bg-bp-soft' : r.correctedAt ? 'text-muted' : undefined)"
        min-width="980px"
        :empty-text="t(search ? 'ward.journal.emptySearch' : tab === 'corrections' ? 'ward.journal.emptyCorrections' : 'ward.journal.emptyDay')"
      >
        <template #cell-time="{ row }">
          <span class="flex flex-col"><span>{{ time(row.givenAt) }}</span><span class="text-[13px] leading-[18px] text-muted">{{ lateNote(row) }}</span></span>
        </template>
        <template #cell-patient="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-semibold" :title="row.patientName">{{ row.patientName }}</span>
            <span class="text-[13px] leading-[18px] text-muted">{{ t('ward.journal.bed', { bed: row.bed }) }}</span>
          </span>
        </template>
        <template #cell-drug="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="flex min-w-0 items-center gap-2">
              <UiBadge v-if="row.correctsId" tone="ballpoint">{{ t('ward.journal.correctionBadge') }}</UiBadge>
              <span class="truncate" :class="row.correctedAt && 'line-through'" :title="row.drug">{{ row.drug }}</span>
            </span>
            <span v-if="row.original" class="line-clamp-2 text-[13px] leading-[18px]" :title="row.reason ?? ''">
              {{ t('ward.journal.correctionNote', { time: time(row.original.recordedAt), quantity: amount(row.quantity, row.unit), original: row.original.quantity }) }} {{ row.reason }}
            </span>
            <span v-else-if="row.correctedAt" class="text-[13px] leading-[18px]">{{ t('ward.journal.correctedAt', { time: time(row.correctedAt) }) }}</span>
            <span v-else class="truncate text-[13px] leading-[18px] text-muted" :title="row.drugDetail">{{ row.drugDetail }}</span>
          </span>
        </template>
        <template #cell-quantity="{ row }">
          <span class="font-semibold whitespace-nowrap" :class="row.correctedAt && 'line-through'">{{ amount(row.quantity, row.unit) }}</span>
        </template>
        <template #cell-action="{ row }">
          <UiButton v-if="canCorrect(row)" size="sm" variant="quiet" :aria-label="t('ward.journal.correctAria', { time: time(row.givenAt), patient: row.patientName, drug: row.drug })" @click="correct(row)">{{ t('ward.journal.correct') }}</UiButton>
        </template>
        <template #cell-signed="{ row }">
          <span class="block truncate text-bp italic" :title="row.signedBy">{{ displayName(row.signedBy) }}</span>
        </template>
      </UiDataTable>
    </div>
    <JournalCorrect v-model:open="correctOpen" :row="correcting" @saved="refresh()" />
  </AppPage>
</template>
