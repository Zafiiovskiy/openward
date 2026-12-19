<script setup lang="ts">
import { reportDefinition, type ReportDefinition } from '#shared/schemas/reports'
import type { Cell, ReportResult, SavedReport } from '#shared/types/reports'
import { formatDay } from '#shared/utils/dates'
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
const body = computed(() => (definition.value ? { name: q('name') || 'Звіт', definition: definition.value, from: q('from'), to: q('to') } : null))

const result = ref<ReportResult | null>(null)
const problem = ref('')
const pending = ref(false)
const shown = ref(100)
async function run() {
  if (!body.value) { problem.value = 'Звіт не знайдено. Поверніться до налаштування звіту.'; return }
  pending.value = true
  problem.value = ''
  try {
    result.value = await $fetch<ReportResult>('/api/reports/run', { method: 'POST', body: body.value })
    shown.value = 100
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    pending.value = false
  }
}
await run()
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
  if (!body.value) return
  try {
    const blob = await $fetch<Blob>('/api/reports/excel', { method: 'POST', body: body.value, responseType: 'blob' })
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
      <span>{{ formatDay(result.from) }} – {{ formatDay(result.to) }}, {{ rowsWord(result.rows.length) }}, сформовано о {{ stamp }}</span>
    </template>
    <template #actions>
      <div class="flex flex-wrap gap-3 print:hidden">
        <UiButton class="h-12" :disabled="pending" @click="run">Оновити</UiButton>
        <UiButton class="h-12" :disabled="!result" @click="excel">Excel</UiButton>
        <UiButton variant="primary" class="h-12" :disabled="!result" @click="print">Друкувати</UiButton>
      </div>
    </template>

    <UiAlert v-if="problem" class="mb-4">{{ problem }}</UiAlert>
    <div v-if="result" class="flex flex-col gap-3">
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
