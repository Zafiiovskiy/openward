<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import type { DrugDetail, MovementRow, StockRow } from '#shared/types/stock'
import { localDate } from '#shared/utils/dates'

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
useHead({ title: () => d.value?.name ?? 'Препарат' })

const receiveOpen = ref(false)
const adjustOpen = ref(false)
const editOpen = ref(false)

const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']
const monthLabel = computed(() => { const [y, m] = month.value.split('-'); return `${MONTHS[Number(m) - 1]} ${y}` })
const shift = (by: number) => { const [y = 0, m = 1] = month.value.split('-').map(Number); const n = new Date(y, m - 1 + by, 1); month.value = localDate(n).slice(0, 7) }
const isCurrent = computed(() => month.value >= localDate().slice(0, 7))

const STATE = { ok: { label: 'достатньо', tone: 'neutral' }, low: { label: 'закінчується', tone: 'marigold' }, out: { label: 'немає', tone: 'danger' } } as const
const KIND = { receive: { label: 'отримано', tone: 'ballpoint' }, administer: { label: 'списано', tone: 'neutral' }, correction: { label: 'виправлення', tone: 'marigold' }, adjust: { label: 'перерахунок', tone: 'marigold' } } as const
const pad = (n: number) => String(n).padStart(2, '0')
const when = (iso: string) => { const t = new Date(iso); return `${pad(t.getDate())}.${pad(t.getMonth() + 1)} ${pad(t.getHours())}:${pad(t.getMinutes())}` }
const exp = (ym: string | null) => (ym ? `${ym.slice(5, 7)}.${ym.slice(0, 4)}` : 'без терміну')

/** For the receive dialog, which takes the stock list's rows. */
const asRow = computed<StockRow[]>(() => (d.value ? [{ id: d.value.id, name: d.value.name, detail: d.value.detail, unit: d.value.unit, controlled: d.value.controlled, stock: d.value.stock, minStock: d.value.minStock, usedWeek: 0, daysLeft: null, nearestExpiry: null, state: d.value.state, active: true }] : []))

const columns = defineColumns<MovementRow>([
  { key: 'when', label: 'Коли', width: '110px', value: (m) => when(m.at), class: 'whitespace-nowrap tabular-nums' },
  { key: 'kind', label: 'Операція', width: '140px' },
  { key: 'who', label: 'Пацієнт або джерело' },
  { key: 'qty', label: 'Кількість', width: '100px', align: 'right' },
  { key: 'balance', label: 'Залишок', width: '96px', align: 'right', value: (m) => m.balance, class: 'tabular-nums' },
  { key: 'by', label: 'Хто', width: '170px' },
])
</script>

<template>
  <AppPage :title="d?.name ?? 'Препарат'" :back="{ to: '/stock', label: 'Склад' }">
    <template v-if="d" #subtitle>
      <span v-if="d.detail">{{ d.detail }}</span>
      <UiBadge v-if="d.controlled" tone="marigold">наркотичний</UiBadge>
    </template>
    <template v-if="d" #actions>
      <div class="flex flex-wrap gap-3">
        <UiButton v-if="auth.can('drugs.manage')" class="h-12" @click="editOpen = true">Змінити</UiButton>
        <UiButton v-if="auth.can('administrations.correct')" class="h-12" @click="adjustOpen = true">Виправити залишок</UiButton>
        <UiButton v-if="auth.can('stock.receive')" variant="primary" class="h-12" @click="receiveOpen = true">Отримати на склад</UiButton>
      </div>
    </template>

    <UiAlert v-if="error">{{ error.statusCode === 404 ? 'Такого препарату немає.' : 'Не вдалося завантажити препарат. Оновіть сторінку.' }}</UiAlert>
    <div v-else-if="d" class="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
      <section class="flex min-w-0 flex-col gap-3" aria-label="Рух препарату">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="mr-auto text-xl font-semibold">Рух препарату</h2>
          <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Попередній місяць" @click="shift(-1)"><ChevronLeft :size="20" :stroke-width="1.75" aria-hidden="true" /></UiButton>
          <span class="min-w-36 text-center font-semibold first-letter:uppercase" aria-live="polite">{{ monthLabel }}</span>
          <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Наступний місяць" :disabled="isCurrent" @click="shift(1)"><ChevronRight :size="20" :stroke-width="1.75" aria-hidden="true" /></UiButton>
        </div>
        <UiDataTable
          caption="Рух препарату за місяць"
          :columns="columns"
          :rows="d.movements"
          :row-key="(m) => m.id"
          :row-class="(m) => (m.kind === 'correction' || m.kind === 'adjust' ? 'bg-bp-soft' : m.corrected ? 'text-muted' : undefined)"
          min-width="820px"
          empty-text="За цей місяць руху не було"
        >
          <template #cell-kind="{ row }"><UiBadge :tone="KIND[row.kind].tone">{{ KIND[row.kind].label }}</UiBadge></template>
          <template #cell-who="{ row }">
            <span class="flex min-w-0 flex-col">
              <span class="truncate" :class="row.corrected && 'line-through'" :title="row.who">{{ row.who || '—' }}</span>
              <span class="truncate text-[13px] leading-[18px] text-muted" :title="row.note">{{ row.corrected ? 'виправлено пізніше' : row.note }}</span>
            </span>
          </template>
          <template #cell-qty="{ row }">
            <span class="font-semibold tabular-nums" :class="[row.quantity > 0 && 'text-bp', row.corrected && 'line-through']">{{ row.quantity > 0 ? '+' : '−' }}{{ Math.abs(row.quantity) }}</span>
          </template>
          <template #cell-by="{ row }"><span class="truncate text-bp italic" :title="row.by">{{ displayName(row.by) }}</span></template>
        </UiDataTable>
      </section>

      <aside class="flex min-w-0 flex-col gap-5" aria-label="Залишок і дані препарату">
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-[13px] text-muted">Залишок</h2>
          <p class="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span class="text-[32px] leading-10 font-semibold tabular-nums">{{ d.stock }} {{ d.unit }}</span>
            <UiBadge :tone="STATE[d.state].tone">{{ STATE[d.state].label }}</UiBadge>
          </p>
          <p class="text-[15px] text-muted">мінімум {{ d.minStock }} {{ d.unit }}</p>
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold first-letter:uppercase">За {{ monthLabel }}</h2>
          <UiDetails class="mt-2" :items="[{ label: 'Отримано', value: `+${d.summary.received}` }, { label: 'Списано', value: `−${d.summary.writtenOff}` }, { label: 'Виправлень', value: String(d.summary.corrections) }]" />
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold">Партії на полиці</h2>
          <p v-if="!d.batches.length" class="mt-2 text-muted">На полиці нічого немає.</p>
          <ul v-else class="mt-2 flex flex-col divide-y divide-line">
            <li v-for="b in d.batches" :key="`${b.batch}-${b.expiresOn}`" class="flex items-center gap-3 py-2">
              <span class="flex min-w-0 flex-1 flex-col"><span class="truncate font-medium">{{ b.batch ?? 'без серії' }}</span><span class="text-[13px] text-muted">до {{ exp(b.expiresOn) }}</span></span>
              <span class="shrink-0 font-semibold tabular-nums">{{ b.left }} {{ d.unit }}</span>
            </li>
          </ul>
          <p class="mt-2 text-[13px] leading-[18px] text-muted">Рахується, що першими беруть упаковки з найближчим терміном.</p>
        </section>
        <section class="rounded-2xl border border-line px-5 py-4">
          <h2 class="text-lg font-semibold">Дані препарату</h2>
          <FieldsView class="mt-2" :defs="fieldDefs.of('drug')" :values="d.fields" :before="[{ label: 'Одиниця обліку', value: d.unit }, { label: 'Наркотичний', value: d.controlled ? 'так' : 'ні' }]" />
        </section>
      </aside>
    </div>

    <StockReceive v-model:open="receiveOpen" :drugs="asRow" :drug-id="d?.id" @saved="refresh()" />
    <StockAdjust v-model:open="adjustOpen" :drug="d ? { id: d.id, name: d.name, unit: d.unit, stock: d.stock } : null" @saved="refresh()" />
    <StockDrugEditor v-model:open="editOpen" :drug="d ? { id: d.id, name: d.name, unit: d.unit, minStock: d.minStock, controlled: d.controlled, fields: d.fields } : null" @saved="refresh()" />
  </AppPage>
</template>
