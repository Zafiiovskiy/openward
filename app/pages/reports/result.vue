<script setup lang="ts">
import { reportDefinition, type ReportDefinition } from '#shared/schemas/reports'
import type { Cell, ReportResult, SavedReport } from '#shared/types/reports'
import { formatPeriod } from '#shared/utils/dates'
import { pluralUk } from '#shared/utils/plural'
import type { Column } from '~/utils/table'

definePageMeta({ can: 'reports.run' })

/**
 * A report's results on their own page: back to its settings, refresh, Excel, print.
 * The table shows 100 rows at a time on screen and every row on paper.
 */
const route = useRoute()
const q = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '')
const { data: saved } = await useFetch('/api/reports', { default: () => [] as SavedReport[] })

const definition = computed<ReportDefinition | null>(() => {
  const fromSaved = saved.value.find((r) => r.id === q('report'))
  if (fromSaved) return fromSaved.definition
  const parsed = reportDefinition.safeParse(decodeDefinition(q('def')))
  return parsed.success ? parsed.data : null
})
// Times are in the address only when the period does not cover whole days.
const times = computed(() => ({ ...(q('fromTime') ? { fromTime: q('fromTime') } : {}), ...(q('toTime') ? { toTime: q('toTime') } : {}) }))
const body = computed(() => (definition.value ? { name: q('name') || 'Звіт', definition: definition.value, from: q('from'), to: q('to'), ...times.value } : null))

const result = ref<ReportResult | null>(null)
const problem = ref('')
const shown = ref(100)
const progress = useProgress()
// Before the first result arrives the page has nothing else to show, so the bar stands in for it.
const showProgress = computed(() => progress.visible.value || (!result.value && !problem.value))
const busy = computed(() => progress.running.value || (!result.value && !problem.value))
/** True while a refresh runs over results already on screen, which then fade until the new ones arrive. */
const refreshing = ref(false)
async function run() {
  const input = body.value
  if (!input) { problem.value = 'Звіт не знайдено. Поверніться до налаштування звіту.'; return }
  problem.value = ''
  refreshing.value = !!result.value
  try {
    result.value = await progress.track(() => $fetch<ReportResult>('/api/reports/run', { method: 'POST', body: input }), { label: 'Формуємо звіт', delay: result.value ? 150 : 0, waitForBar: !result.value })
    shown.value = 100
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    refreshing.value = false
  }
}
// Runs in the browser, so the page opens at once and shows the bar while the report is made.
onMounted(run)
useHead({ title: () => result.value?.name ?? 'Звіт' })

const back = computed(() => ({ path: '/reports', query: { ...route.query } }))
const pad = (n: number) => String(n).padStart(2, '0')
const stamp = computed(() => { if (!result.value) return ''; const d = new Date(result.value.generatedAt); return `${pad(d.getHours())}:${pad(d.getMinutes())}` })
const rowsWord = (n: number) => `${n} ${pluralUk(n, ['рядок', 'рядки', 'рядків'])}`

type Row = Record<string, Cell> & { __i: number }
const rows = computed<Row[]>(() => (result.value?.rows ?? []).map((r, i) => ({ ...r, __i: i })))
const columns = computed<Column<Row>[]>(() => (result.value?.columns ?? [])
  .filter((c) => c.key !== definition.value?.groupBy || (definition.value?.columns ?? []).includes(c.key))
  .map((c) => ({ key: c.key.replace(/\./g, '_'), label: c.label, align: c.kind === 'number' ? 'right' : 'left', value: (r: Row) => formatCell(r[c.key] ?? null, c.kind), class: c.kind === 'number' ? 'tabular-nums whitespace-nowrap' : 'whitespace-nowrap' })))
const groupKey = computed(() => definition.value?.groupBy ?? null)
const groupColumn = computed(() => result.value?.columns.find((c) => c.key === groupKey.value))
const totals = computed(() => (result.value ? result.value.columns.filter((c) => c.key in result.value!.totals).map((c) => `${c.label}: ${formatCell(result.value!.totals[c.key]!, 'number')}`) : []))

async function excel() {
  const input = body.value
  if (!input) return
  problem.value = ''
  try {
    const blob = await progress.track(() => $fetch<Blob>('/api/reports/excel', { method: 'POST', body: input, responseType: 'blob' }), { label: 'Готуємо файл Excel' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${result.value?.name ?? 'Звіт'} ${q('from')}–${q('to')}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  }
}
const print = () => window.print()
</script>

<template>
  <AppPage :title="result?.name ?? q('name') ?? 'Звіт'" :back="{ to: back, label: 'Налаштування звіту' }">
    <template v-if="result" #subtitle>
      <span>{{ formatPeriod(result.from, result.to, result.fromTime, result.toTime) }}, {{ rowsWord(result.rows.length) }}, сформовано о {{ stamp }}</span>
    </template>
    <template #actions>
      <div class="flex flex-wrap gap-3 print:hidden">
        <UiButton class="h-12" :disabled="busy" @click="run">Оновити</UiButton>
        <UiButton class="h-12" :disabled="!result || busy" @click="excel">Excel</UiButton>
        <UiButton variant="primary" class="h-12" :disabled="!result || busy" @click="print">Друкувати</UiButton>
      </div>
    </template>

    <UiAlert v-if="problem" class="mb-4">{{ problem }}</UiAlert>
    <div v-if="showProgress" class="mb-4 rounded-xl border border-line bg-paper px-5 py-4 print:hidden" aria-live="polite">
      <UiProgress :value="progress.value.value" :label="progress.label.value || 'Формуємо звіт'" />
    </div>
    <div v-if="result" class="flex flex-col gap-3 transition-opacity" :class="{ 'opacity-50': refreshing }" :aria-busy="refreshing">
      <p class="text-[15px] text-muted">{{ result.summary }}</p>
      <UiDataTable
        :caption="result.name"
        :columns="columns"
        :rows="rows"
        :row-key="(r) => String(r.__i)"
        :row-class="(r) => (r.__i >= shown ? 'hidden print:table-row' : undefined)"
        :group-by="groupKey ? (r) => formatCell(r[groupKey!] ?? null, groupColumn?.kind ?? 'text') : undefined"
        :min-width="`${Math.max(640, columns.length * 120)}px`"
        empty-text="За цей період нічого немає. Спробуйте інший період або приберіть фільтри."
      />
      <div class="flex flex-wrap items-center gap-3">
        <p v-if="totals.length" class="mr-auto font-semibold">Разом. {{ totals.join(', ') }}</p>
        <p class="text-[15px] text-muted print:hidden">Показано {{ Math.min(shown, rows.length) }} з {{ rows.length }}</p>
        <UiButton v-if="shown < rows.length" size="sm" class="h-11 print:hidden" @click="shown += 100">Показати ще 100</UiButton>
      </div>
    </div>
  </AppPage>
</template>
