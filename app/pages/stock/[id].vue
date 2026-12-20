<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import type { DrugDetail, MovementRow, StockRow } from '#shared/types/stock'
import { intlLocale } from '#shared/i18n'
import { localDate } from '#shared/utils/dates'
import { unitText } from '#shared/utils/plural'

definePageMeta({ can: 'stock.view' })

/** One drug: what is left and in which batches, every movement of a month, its data. */
const route = useRoute()
const auth = useAuth()
const fieldDefs = useFieldDefs()
const id = computed(() => String(route.params['id']))
const month = ref(typeof route.query['month'] === 'string' ? route.query['month'] : localDate().slice(0, 7))
watch(month, (m) => navigateTo({ query: { month: m === localDate().slice(0, 7) ? undefined : m } }, { replace: true }))
// Typed explicitly: on a path built at run time Nuxt serializes branded ids into objects.
const { data: d, error, refresh } = await useFetch<DrugDetail>(() => `/api/drugs/${id.value}`, { query: { month } })
useHead({ title: () => d.value?.name ?? t('stock.drug.fallbackTitle') })

const receiveOpen = ref(false)
const adjustOpen = ref(false)
const editOpen = ref(false)
const toast = useToast()
const { confirm } = useConfirm()
const problem = ref('')
/** Archive asks first and says what stays; the server refuses while any is on the shelf. */
async function setArchived(archived: boolean) {
  problem.value = ''
  if (archived && !(await confirm({ title: t('stock.archive.title'), text: t('stock.archive.text', { drug: d.value!.name }), confirmLabel: t('stock.archive.action'), danger: true }))) return
  try {
    const result = await $fetch<{ message: string }>(`/api/drugs/${id.value}/archive`, { method: 'POST', body: { archived } })
    toast.success(result.message)
    await refresh()
  } catch (e) {
    problem.value = apiErrors(e)[0]?.message ?? genericError()
  }
}

/** "грудень 2026", "December 2026". */
const monthLabel = computed(() => {
  const [y = 0, m = 1] = month.value.split('-').map(Number)
  return `${new Intl.DateTimeFormat(intlLocale(), { month: 'long' }).format(new Date(y, m - 1, 1))} ${y}`
})
const shift = (by: number) => { const [y = 0, m = 1] = month.value.split('-').map(Number); const n = new Date(y, m - 1 + by, 1); month.value = localDate(n).slice(0, 7) }
const isCurrent = computed(() => month.value >= localDate().slice(0, 7))

const STATE = { ok: { label: 'stock.state.ok', tone: 'neutral' }, low: { label: 'stock.state.low', tone: 'marigold' }, out: { label: 'stock.state.out', tone: 'danger' } } as const
const KIND = { receive: { label: 'stock.kinds.receive', tone: 'ballpoint' }, administer: { label: 'stock.kinds.administer', tone: 'neutral' }, correction: { label: 'stock.kinds.correction', tone: 'marigold' }, adjust: { label: 'stock.kinds.adjust', tone: 'marigold' }, opening: { label: 'stock.kinds.opening', tone: 'ballpoint' } } as const
const pad = (n: number) => String(n).padStart(2, '0')
/** Ukrainian writes 19.12, English 19/12. */
const sep = () => (intlLocale() === 'en-GB' ? '/' : '.')
const when = (iso: string) => { const at = new Date(iso); return `${pad(at.getDate())}${sep()}${pad(at.getMonth() + 1)} ${pad(at.getHours())}:${pad(at.getMinutes())}` }
const exp = (ym: string | null) => (ym ? `${ym.slice(5, 7)}${sep()}${ym.slice(0, 4)}` : t('stock.drug.noExpiry'))

/** For the receive dialog, which takes the stock list's rows. */
const asRow = computed<StockRow[]>(() => (d.value ? [{ id: d.value.id, name: d.value.name, detail: d.value.detail, unit: d.value.unit, stock: d.value.stock, minStock: d.value.minStock, usedWeek: 0, daysLeft: null, nearestExpiry: null, state: d.value.state, active: true }] : []))

const columns = computed(() => defineColumns<MovementRow>([
  { key: 'when', label: t('stock.drug.columns.when'), width: '110px', value: (m) => when(m.at), sort: (m) => m.at, class: 'whitespace-nowrap tabular-nums' },
  { key: 'kind', label: t('stock.drug.columns.kind'), width: '140px', sort: (m) => t(KIND[m.kind].label) },
  { key: 'who', label: t('stock.drug.columns.who'), sort: (m) => m.who },
  { key: 'qty', label: t('stock.drug.columns.quantity'), width: '100px', align: 'right', sort: (m) => m.quantity },
  { key: 'balance', label: t('stock.drug.columns.balance'), width: '96px', align: 'right', value: (m) => m.balance, class: 'tabular-nums' },
  { key: 'by', label: t('stock.drug.columns.by'), width: '170px', sort: (m) => displayName(m.by) },
]))
const summaryItems = computed(() => (d.value
  ? [
      { label: t('stock.drug.summary.received'), value: `+${d.value.summary.received}` },
      { label: t('stock.drug.summary.writtenOff'), value: `−${d.value.summary.writtenOff}` },
      { label: t('stock.drug.summary.corrections'), value: String(d.value.summary.corrections) },
    ]
  : []))
</script>

<template>
  <AppPage :title="d?.name ?? t('stock.drug.fallbackTitle')" :back="{ to: '/stock', label: t('stock.title') }">
    <template v-if="d" #subtitle>
      <span v-if="d.detail">{{ d.detail }}</span>
    </template>
    <template v-if="d" #actions>
      <div class="flex flex-wrap gap-3">
        <UiButton v-if="auth.can('drugs.manage')" class="h-12" @click="editOpen = true">{{ t('common.change') }}</UiButton>
        <UiButton v-if="auth.can('drugs.manage')" variant="quiet" class="h-12" :class="d.active && 'text-danger'" @click="setArchived(d.active)">{{ t(d.active ? 'stock.archive.action' : 'stock.archive.restore') }}</UiButton>
        <UiButton v-if="d.active && auth.can('stock.recount')" class="h-12" @click="adjustOpen = true">{{ t('stock.adjust.title') }}</UiButton>
        <UiButton v-if="d.active && auth.can('stock.receive')" variant="primary" class="h-12" @click="receiveOpen = true">{{ t('stock.receive.title') }}</UiButton>
      </div>
    </template>

    <UiAlert v-if="problem" class="mb-4">{{ problem }}</UiAlert>
    <UiAlert v-if="d && !d.active" tone="info" class="mb-4">{{ t('stock.archive.archived') }}</UiAlert>
    <UiAlert v-if="error">{{ error.statusCode === 404 ? t('stock.drug.notFound') : t('stock.drug.loadError') }}</UiAlert>
    <div v-else-if="d" class="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
      <section class="flex min-w-0 flex-col gap-3" :aria-label="t('stock.drug.movements')">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="mr-auto text-xl font-semibold">{{ t('stock.drug.movements') }}</h2>
          <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('stock.drug.previousMonth')" @click="shift(-1)"><ChevronLeft :size="20" :stroke-width="1.75" aria-hidden="true" /></UiButton>
          <span class="min-w-36 text-center font-semibold first-letter:uppercase" aria-live="polite">{{ monthLabel }}</span>
          <UiButton size="sm" class="h-11 w-11 px-0" :aria-label="t('stock.drug.nextMonth')" :disabled="isCurrent" @click="shift(1)"><ChevronRight :size="20" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        </div>
        <UiDataTable
          :caption="t('stock.drug.movementsCaption')"
          :columns="columns"
          :rows="d.movements"
          :row-key="(m) => m.id"
          :row-class="(m) => (m.kind === 'correction' || m.kind === 'adjust' ? 'bg-bp-soft' : m.corrected ? 'text-muted' : undefined)"
          min-width="820px"
          :empty-text="t('stock.drug.noMovements')"
        >
          <template #cell-kind="{ row }"><UiBadge :tone="KIND[row.kind].tone">{{ t(KIND[row.kind].label) }}</UiBadge></template>
          <template #cell-who="{ row }">
            <span class="flex min-w-0 flex-col">
              <span class="truncate" :class="row.corrected && 'line-through'" :title="row.who">{{ row.who || '—' }}</span>
              <span class="truncate text-[13px] leading-[18px] text-muted" :title="row.note">{{ row.corrected ? t('stock.drug.correctedLater') : row.note }}</span>
            </span>
          </template>
          <template #cell-qty="{ row }">
            <span class="font-semibold tabular-nums" :class="[row.quantity > 0 && 'text-bp', row.corrected && 'line-through']">{{ row.quantity > 0 ? '+' : '−' }}{{ Math.abs(row.quantity) }}</span>
          </template>
          <template #cell-by="{ row }"><span class="truncate text-bp italic" :title="row.by">{{ displayName(row.by) }}</span></template>
        </UiDataTable>
      </section>

      <aside class="flex min-w-0 flex-col gap-5" :aria-label="t('stock.drug.aside')">
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-[13px] text-muted">{{ t('stock.drug.stock') }}</h2>
          <p class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span class="text-[32px] leading-10 font-semibold tabular-nums">{{ d.stock }} {{ unitText(d.unit) }}</span>
            <UiBadge :tone="STATE[d.state].tone">{{ t(STATE[d.state].label) }}</UiBadge>
          </p>
          <p class="text-[15px] text-muted">{{ t('stock.drug.minimum', { stock: d.minStock, unit: unitText(d.unit) }) }}</p>
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold first-letter:uppercase">{{ t('stock.drug.forMonth', { month: monthLabel }) }}</h2>
          <UiDetails class="mt-2" :items="summaryItems" />
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold">{{ t('stock.drug.batches') }}</h2>
          <p v-if="!d.batches.length" class="mt-2 text-muted">{{ t('stock.drug.noBatches') }}</p>
          <ul v-else class="mt-2 flex flex-col divide-y divide-line">
            <li v-for="b in d.batches" :key="`${b.batch}-${b.expiresOn}`" class="flex items-center gap-3 py-2">
              <span class="flex min-w-0 flex-1 flex-col"><span class="truncate font-medium">{{ b.batch ?? t('stock.drug.noBatch') }}</span><span class="text-[13px] text-muted">{{ b.expiresOn ? t('stock.drug.until', { date: exp(b.expiresOn) }) : exp(null) }}</span></span>
              <span class="shrink-0 font-semibold tabular-nums">{{ b.left }} {{ unitText(d.unit) }}</span>
            </li>
          </ul>
          <p class="mt-2 text-[13px] leading-[18px] text-muted">{{ t('stock.drug.firstExpiryFirst') }}</p>
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold">{{ t('stock.drug.data') }}</h2>
          <FieldsView class="mt-2" :defs="fieldDefs.of('drug')" :values="d.fields" :before="[{ label: t('stock.drug.unit'), value: unitText(d.unit) }]" />
        </section>
      </aside>
    </div>

    <StockReceive v-model:open="receiveOpen" :drugs="asRow" :drug-id="d?.id" @saved="refresh()" />
    <StockAdjust v-model:open="adjustOpen" :drug="d ? { id: d.id, name: d.name, unit: d.unit, stock: d.stock } : null" @saved="refresh()" />
    <StockDrugEditor v-model:open="editOpen" :drug="d ? { id: d.id, name: d.name, unit: d.unit, minStock: d.minStock, fields: d.fields } : null" @saved="refresh()" />
  </AppPage>
</template>
