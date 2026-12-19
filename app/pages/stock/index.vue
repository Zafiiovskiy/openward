<script setup lang="ts">
import type { StockRow } from '#shared/types/stock'
import { localDate } from '#shared/utils/dates'
import { pluralUk } from '#shared/utils/plural'

definePageMeta({ can: 'stock.view' })
useHead({ title: 'Склад' })

/** The ward's shelf: what is left, how long it lasts, what expires first. */
const auth = useAuth()
type Tab = 'all' | 'low' | 'soon'
const tab = ref<Tab>('all')
const search = ref('')
const receiveOpen = ref(false)
const drugOpen = ref(false)
const { data: rows, error, refresh } = await useFetch('/api/stock', { default: () => [] as StockRow[] })

/** Expiring "soon": this month or the next two. */
const soonLimit = (() => { const d = new Date(); d.setMonth(d.getMonth() + 2); return localDate(d).slice(0, 7) })()
const isSoon = (r: StockRow) => Boolean(r.nearestExpiry && r.nearestExpiry <= soonLimit)
const isLow = (r: StockRow) => r.state !== 'ok'
const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (rows.value as StockRow[])
    .filter((r) => (tab.value === 'low' ? isLow(r) : tab.value === 'soon' ? isSoon(r) : true))
    .filter((r) => !q || `${r.name} ${r.detail}`.toLowerCase().includes(q))
})
const count = (f: (r: StockRow) => boolean) => (rows.value as StockRow[]).filter(f).length

const STATE = { ok: { label: 'достатньо', tone: 'neutral' }, low: { label: 'закінчується', tone: 'marigold' }, out: { label: 'немає', tone: 'danger' } } as const
const month = (ym: string | null) => (ym ? `${ym.slice(5, 7)}.${ym.slice(0, 4)}` : '—')
const lasts = (r: StockRow) => (r.daysLeft === null ? '—' : r.daysLeft > 99 ? 'понад 99 днів' : `${r.daysLeft} ${pluralUk(r.daysLeft, ['день', 'дні', 'днів'])}`)

const columns = defineColumns<StockRow>([
  { key: 'name', label: 'Препарат' },
  { key: 'stock', label: 'Залишок', width: '110px', align: 'right', value: (r) => `${r.stock} ${r.unit}`, class: 'font-semibold whitespace-nowrap' },
  { key: 'min', label: 'Мінімум', width: '90px', align: 'right', value: (r) => r.minStock },
  { key: 'week', label: 'За 7 днів', width: '96px', align: 'right', value: (r) => r.usedWeek },
  { key: 'lasts', label: 'Вистачить на', width: '140px', value: lasts, class: 'whitespace-nowrap' },
  { key: 'expiry', label: 'Найближчий термін', width: '160px', value: (r) => month(r.nearestExpiry) },
  { key: 'state', label: 'Стан', width: '140px' },
])
</script>

<template>
  <AppPage title="Склад">
    <template #actions>
      <UiSegmented
        v-model="tab"
        label="Які препарати"
        :options="[{ value: 'all', label: 'Усі', count: count(() => true) }, { value: 'low', label: 'Закінчуються', count: count(isLow) }, { value: 'soon', label: 'Термін спливає', count: count(isSoon) }]"
      />
      <UiSearchInput v-model="search" label="Пошук препарату" placeholder="Назва препарату" class="w-full sm:w-52" />
      <UiButton v-if="auth.can('drugs.manage')" class="h-12" @click="drugOpen = true">Додати препарат</UiButton>
      <UiButton v-if="auth.can('stock.receive')" variant="primary" class="h-12" @click="receiveOpen = true">Отримати на склад</UiButton>
    </template>

    <UiAlert v-if="error">Не вдалося завантажити склад. Оновіть сторінку.</UiAlert>
    <UiDataTable
      v-else
      caption="Склад відділення"
      :columns="columns"
      :rows="filtered"
      :row-key="(r) => r.id"
      :row-to="(r) => `/stock/${r.id}`"
      min-width="1000px"
      :empty-text="search ? 'Нічого не знайдено. Перевірте назву.' : tab === 'low' ? 'Усього достатньо' : tab === 'soon' ? 'Найближчими місяцями нічого не спливає' : 'Препаратів ще немає'"
    >
      <template #cell-name="{ row }">
        <span class="flex min-w-0 flex-col">
          <span class="flex min-w-0 items-center gap-2"><span class="truncate font-semibold" :title="row.name">{{ row.name }}</span><UiBadge v-if="row.controlled" tone="marigold">наркотичний</UiBadge></span>
          <span class="truncate text-[13px] leading-[18px] text-muted" :title="row.detail">{{ row.detail }}</span>
        </span>
      </template>
      <template #cell-state="{ row }">
        <UiBadge :tone="STATE[row.state].tone">{{ STATE[row.state].label }}</UiBadge>
      </template>
    </UiDataTable>

    <StockReceive v-model:open="receiveOpen" :drugs="rows" @saved="refresh()" />
    <StockDrugEditor v-model:open="drugOpen" @saved="(id) => navigateTo(`/stock/${id}`)" />
  </AppPage>
</template>
