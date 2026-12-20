<script setup lang="ts">
import type { StockRow } from '#shared/types/stock'
import { addMonths, formatMonth, localMonth } from '#shared/utils/dates'
import { shortQuantity } from '#shared/utils/plural'
import { drugPath } from '#shared/routes'

definePageMeta({ can: 'stock.view' })
useHead({ title: () => t('stock.title') })

/** The ward's shelf: what is left, how long it lasts, what expires first. */
const auth = useAuth()
type Tab = 'all' | 'low' | 'soon'
const tab = ref<Tab>('all')
const search = ref('')
const receiveOpen = ref(false)
const drugOpen = ref(false)
const { data: rows, error, refresh } = await useFetch('/api/stock', { default: () => [] as StockRow[] })

/** Expiring "soon": this month or the next two. */
const soonLimit = addMonths(localMonth(), 2)
const isSoon = (r: StockRow) => Boolean(r.nearestExpiry && r.nearestExpiry <= soonLimit)
const isLow = (r: StockRow) => r.state !== 'ok'
const filtered = computed(() => {
  return (rows.value as StockRow[])
    .filter((r) => (tab.value === 'low' ? isLow(r) : tab.value === 'soon' ? isSoon(r) : true))
    .filter((r) => matchesText(search.value, r.name, r.detail))
})
const count = (f: (r: StockRow) => boolean) => (rows.value as StockRow[]).filter(f).length

const STATE = { ok: { label: 'stock.state.ok', tone: 'neutral' }, low: { label: 'stock.state.low', tone: 'marigold' }, out: { label: 'stock.state.out', tone: 'danger' } } as const
/** "03.2028", or "03/2028" in English. */
const lasts = (r: StockRow) => (r.daysLeft === null ? '—' : r.daysLeft > 99 ? t('stock.list.lastsOver') : t('stock.list.days', { count: r.daysLeft }))

const columns = computed(() => defineColumns<StockRow>([
  { key: 'name', label: t('stock.list.columns.drug'), sort: (r) => r.name },
  { key: 'stock', label: t('stock.list.columns.stock'), width: '110px', align: 'right', value: (r) => shortQuantity(r.stock, r.unit), sort: (r) => r.stock, class: 'font-semibold whitespace-nowrap' },
  { key: 'min', label: t('stock.list.columns.min'), width: '90px', align: 'right', value: (r) => r.minStock },
  { key: 'week', label: t('stock.list.columns.week'), width: '96px', align: 'right', value: (r) => r.usedWeek },
  { key: 'lasts', label: t('stock.list.columns.lasts'), width: '140px', value: lasts, sort: (r) => r.daysLeft, class: 'whitespace-nowrap' },
  { key: 'expiry', label: t('stock.list.columns.expiry'), width: '160px', value: (r) => formatMonth(r.nearestExpiry), sort: (r) => r.nearestExpiry },
  { key: 'state', label: t('stock.list.columns.state'), width: '140px', sort: (r) => ({ out: 2, low: 1, ok: 0 })[r.state] },
]))
const tabs = computed(() => [
  { value: 'all', label: t('stock.list.tabs.all'), count: count(() => true) },
  { value: 'low', label: t('stock.list.tabs.low'), count: count(isLow) },
  { value: 'soon', label: t('stock.list.tabs.soon'), count: count(isSoon) },
])
const emptyText = computed(() => t(search.value ? 'stock.list.empty.search' : `stock.list.empty.${tab.value}`))
</script>

<template>
  <AppPage :title="t('stock.title')">
    <template #actions>
      <UiSegmented
        v-model="tab"
        :label="t('stock.list.filterLabel')"
        :options="tabs"
      />
      <UiSearchInput v-model="search" :label="t('stock.list.search')" :placeholder="t('stock.list.searchPlaceholder')" class="w-full sm:w-52" />
      <UiButton v-if="auth.can('drugs.manage')" class="h-12" @click="drugOpen = true">{{ t('stock.list.addDrug') }}</UiButton>
      <UiButton v-if="auth.can('stock.receive')" variant="primary" class="h-12" @click="receiveOpen = true">{{ t('stock.receive.title') }}</UiButton>
    </template>

    <UiAlert v-if="error">{{ t('stock.list.loadError') }}</UiAlert>
    <UiDataTable
      v-else
      :caption="t('stock.list.caption')"
      :columns="columns"
      :rows="filtered"
      :row-key="(r) => r.id"
      :row-to="(r) => drugPath(r.id)"
      min-width="1000px"
      :empty-text="emptyText"
    >
      <template #cell-name="{ row }">
        <span class="flex min-w-0 flex-col">
          <span class="flex min-w-0 items-center gap-2"><span class="truncate font-semibold" :title="row.name">{{ row.name }}</span></span>
          <span class="truncate text-[13px] leading-[18px] text-muted" :title="row.detail">{{ row.detail }}</span>
        </span>
      </template>
      <template #cell-state="{ row }">
        <UiBadge :tone="STATE[row.state].tone">{{ t(STATE[row.state].label) }}</UiBadge>
      </template>
    </UiDataTable>

    <StockReceive v-model:open="receiveOpen" :drugs="rows" @saved="refresh()" />
    <StockDrugEditor v-model:open="drugOpen" @saved="(id) => navigateTo(drugPath(id))" />
  </AppPage>
</template>
