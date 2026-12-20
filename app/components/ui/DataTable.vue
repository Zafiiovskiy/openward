<script setup lang="ts" generic="Row">
import { currentLocale } from '#shared/i18n'
import { nextSort, pageWindow, sortGetter, sortRows, type Column, type TableSort } from '~/utils/table'

/**
 * The one table used across OpenWard: beds list, patients, stock, journal, reports.
 * Real <table> markup; a row becomes a link with `rowTo`, optional groups with `groupBy`,
 * and any cell can be replaced through a `#cell-<key>` slot.
 *
 * Every table sorts and pages the same way. A click on a column's name sorts by it: descending,
 * then ascending, then back to the list's own order; the rows glide to their new places. Long
 * lists come `pageSize` rows at a time; a new page shows skeleton rows for a moment and then
 * fades its rows in, while the table keeps its height. Printing prints every row in the order
 * on screen. The page and sort are kept for the visit, so coming back from a row's page lands
 * where you were.
 */
const props = withDefaults(defineProps<{
  caption: string
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  rowTo?: (row: Row) => string | undefined
  groupBy?: (row: Row) => string
  rowClass?: (row: Row) => string | undefined
  emptyText?: string
  minWidth?: string
  pageSize?: number
}>(), { pageSize: 25 })

const route = useRoute()
const state = useState<{ page: number; sort: TableSort | null }>(`table:${route.path}:${props.caption}`, () => ({ page: 1, sort: null }))

/* Sorting */
const sortable = (column: Column<Row>) => sortGetter(column) !== null
const sorted = computed(() => {
  const sort = state.value.sort
  const column = sort && props.columns.find((c) => c.key === sort.key)
  const get = column && sortGetter(column)
  return sort && get ? sortRows(props.rows, get, sort.dir, currentLocale()) : props.rows
})
const dirOf = (column: Column<Row>) => (state.value.sort?.key === column.key ? state.value.sort.dir : null)
const ariaSort = (column: Column<Row>) => {
  const dir = dirOf(column)
  return dir === 'desc' ? 'descending' : dir === 'asc' ? 'ascending' : sortable(column) ? 'none' : undefined
}
/** What the next click does, as a sentence for screen readers and the tooltip. */
const sortLabel = (column: Column<Row>) => {
  const next = nextSort(state.value.sort, column.key)
  const key = !next ? 'app.ui.table.sortOff' : next.dir === 'desc' ? 'app.ui.table.sortDesc' : 'app.ui.table.sortAsc'
  return t(key, { column: column.label })
}
function toggleSort(column: Column<Row>) {
  freeze()
  state.value = { page: 1, sort: nextSort(state.value.sort, column.key) }
}

/*
 * A browser fits a table's columns to the rows it shows, so another page or order would nudge
 * every column. Before the first sort or page change the columns keep the widths they have; new
 * data, new columns or another window size let them fit again.
 */
const table = ref<HTMLTableElement>()
const frozen = ref<number[] | null>(null)
function freeze() {
  const cells = table.value?.tHead?.rows[0]?.cells
  if (!frozen.value && cells) frozen.value = [...cells].map((cell) => cell.getBoundingClientRect().width)
}
const thaw = () => { frozen.value = null }
watch([() => props.rows, () => props.columns], thaw)

/* Pages */
const printing = ref(false)
const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / props.pageSize)))
const page = computed(() => Math.min(state.value.page, pageCount.value))
const paged = computed(() => pageCount.value > 1 && !printing.value)
const visible = computed(() => (paged.value ? sorted.value.slice((page.value - 1) * props.pageSize, page.value * props.pageSize) : sorted.value))
const range = computed(() => ({
  from: (page.value - 1) * props.pageSize + 1,
  to: Math.min(page.value * props.pageSize, sorted.value.length),
  total: sorted.value.length,
}))

const groups = computed(() => {
  if (!props.groupBy) return [{ label: '', rows: visible.value }]
  const byLabel = new Map<string, Row[]>()
  for (const row of visible.value) {
    const label = props.groupBy(row)
    const list = byLabel.get(label) ?? []
    list.push(row)
    byLabel.set(label, list)
  }
  return [...byLabel].map(([label, rows]) => ({ label, rows }))
})

/*
 * Changing page: the rows go, skeleton rows stand in their place for a moment, then the new rows
 * fade in one after another. The box keeps its height meanwhile (and on a shorter last page), so
 * the pager stays under the pointer.
 */
const SKELETON_MS = 220
const box = ref<HTMLElement>()
const skeleton = ref(0)
const holdHeight = ref<number | null>(null)
const ready = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function goTo(target: number) {
  const next = Math.min(Math.max(1, target), pageCount.value)
  if (next === page.value) return
  freeze()
  holdHeight.value = Math.max(holdHeight.value ?? 0, box.value?.offsetHeight ?? 0)
  const top = box.value?.getBoundingClientRect().top ?? 0
  if (top < 0) box.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  clearTimeout(timer)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    state.value = { ...state.value, page: next }
    return
  }
  skeleton.value = Math.min(props.pageSize, sorted.value.length - (next - 1) * props.pageSize)
  timer = setTimeout(() => {
    skeleton.value = 0
    state.value = { ...state.value, page: next }
  }, SKELETON_MS)
}
// A full page needs no held height; new rows (a search, a live update) start from scratch.
watch(visible, (rows) => { if (!skeleton.value && rows.length === props.pageSize) holdHeight.value = null })
watch(() => props.rows, () => { holdHeight.value = null })

const PAGE_BUTTON = 'size-11 items-center justify-center rounded-lg border border-transparent text-[15px] font-semibold tabular-nums select-motion hover:border-line-strong disabled:opacity-45 disabled:hover:border-transparent'

/** Skeleton bars of slightly different lengths, the same on every page. */
const barWidth = (row: number, col: number) => `${45 + ((row * 7 + col * 13) % 5) * 10}%`

const beforePrint = () => { printing.value = true; thaw() }
const afterPrint = () => { printing.value = false }
onMounted(() => {
  window.addEventListener('beforeprint', beforePrint)
  window.addEventListener('afterprint', afterPrint)
  window.addEventListener('resize', thaw)
  // Rows that arrive with the page don't animate; groups and rows that come later do.
  requestAnimationFrame(() => { ready.value = true })
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('beforeprint', beforePrint)
  window.removeEventListener('afterprint', afterPrint)
  window.removeEventListener('resize', thaw)
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div ref="box" class="relative overflow-x-auto print:overflow-visible print:!min-h-0" :style="{ minHeight: holdHeight ? `${holdHeight}px` : undefined }" :aria-busy="skeleton > 0">
      <table ref="table" class="w-full border-separate print:!min-w-0 print:text-[11px] print:leading-4 border-spacing-0 rounded-xl border border-line text-[15px] leading-[22px] tabular-nums" :class="frozen && 'table-fixed'" :style="{ minWidth }">
        <caption class="sr-only">{{ caption }}</caption>
        <colgroup>
          <col v-for="(column, i) in columns" :key="column.key" :style="{ width: frozen?.[i] ? `${frozen[i]}px` : column.width }">
        </colgroup>
        <thead>
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              :aria-sort="ariaSort(column)"
              class="h-11 border-b border-line bg-sheet text-sm leading-[18px] font-medium whitespace-nowrap text-muted first:rounded-tl-xl last:rounded-tr-xl"
              :class="[column.align === 'right' ? 'text-right' : 'text-left', sortable(column) ? 'p-0' : 'px-4 py-2.5']"
            >
              <button
                v-if="sortable(column)"
                type="button"
                class="flex min-h-11 w-full items-center gap-1.5 px-4 py-2.5 font-medium whitespace-nowrap select-motion hover:text-ink print:px-0 print:py-1"
                :class="[column.align === 'right' ? 'flex-row-reverse text-right' : 'text-left', dirOf(column) && 'text-ink']"
                :title="sortLabel(column)"
                @click="toggleSort(column)"
              >
                <span class="min-w-0 truncate">{{ column.label }}</span>
                <span class="sr-only">. {{ sortLabel(column) }}</span>
                <UiSortIcon :dir="dirOf(column)" class="print:hidden" />
              </button>
              <span v-else :class="column.srOnly && 'sr-only'">{{ column.label }}</span>
            </th>
          </tr>
        </thead>

        <tbody v-if="skeleton" class="print:hidden">
          <tr v-for="r in skeleton" :key="`skeleton-${r}`" aria-hidden="true">
            <td v-for="(column, c) in columns" :key="column.key" class="h-[43px] border-b border-line px-4 py-2.5 align-middle" :class="column.align === 'right' && 'text-right'">
              <span v-if="!column.srOnly" class="skeleton-bar inline-block h-3 max-w-full rounded-full align-middle" :style="{ width: barWidth(r, c), animationDelay: `${r * 30}ms` }" />
            </td>
          </tr>
        </tbody>

        <template v-else>
          <TransitionGroup v-for="group in groups" :key="group.label" tag="tbody" name="table-row" :appear="ready">
            <tr v-if="group.label" key="__group">
              <th :colspan="columns.length" scope="rowgroup" class="px-4 pt-4 pb-1.5 text-left text-[17px] font-semibold">
                <slot name="group" :label="group.label" :rows="group.rows">{{ group.label }}</slot>
              </th>
            </tr>
            <tr
              v-for="(row, i) in group.rows"
              :key="rowKey(row)"
              class="relative hover:bg-sheet"
              :class="rowClass?.(row)"
              :style="{ '--row-delay': `${Math.min(i, 12) * 18}ms` }"
            >
              <td
                v-for="(column, index) in columns"
                :key="column.key"
                class="border-b border-line px-4 py-2.5 align-middle"
                :class="[column.align === 'right' ? 'text-right' : 'text-left', column.class]"
              >
                <NuxtLink v-if="index === 0 && rowTo?.(row)" :to="rowTo(row)" class="text-ink no-underline after:absolute after:inset-0" data-ripple-host="tr">
                  <slot :name="`cell-${column.key}`" :row="row">{{ column.value?.(row) }}</slot>
                </NuxtLink>
                <slot v-else :name="`cell-${column.key}`" :row="row">{{ column.value?.(row) }}</slot>
              </td>
            </tr>
          </TransitionGroup>
        </template>

        <tbody v-if="!rows.length">
          <tr>
            <td :colspan="columns.length" class="px-4 py-8 text-center text-muted">{{ emptyText ?? t('app.ui.table.empty') }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="paged" :aria-label="t('app.ui.table.pages', { caption })" class="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
      <p class="text-[15px] text-muted tabular-nums" aria-live="polite">{{ t('app.ui.table.range', range) }}</p>
      <div class="ml-auto flex items-center gap-1">
        <button type="button" :class="[PAGE_BUTTON, 'inline-flex']" :disabled="page === 1" :aria-label="t('app.ui.table.previous')" @click="goTo(page - 1)">
          <svg class="size-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5 7 10l5 5" /></svg>
        </button>
        <template v-for="(p, i) in pageWindow(page, pageCount)" :key="p ?? `gap-${i}`">
          <span v-if="p === null" class="hidden w-8 text-center text-muted sm:inline" aria-hidden="true">…</span>
          <button
            v-else
            type="button"
            :class="[PAGE_BUTTON, 'hidden sm:inline-flex', p === page ? 'selected-edge bg-bp-soft text-bp-deep' : 'text-ink']"
            :aria-current="p === page ? 'page' : undefined"
            :aria-label="t('app.ui.table.page', { page: p })"
            @click="goTo(p)"
          >
            {{ p }}
          </button>
        </template>
        <span class="px-2 text-[15px] text-muted tabular-nums sm:hidden">{{ t('app.ui.table.pageOf', { page, count: pageCount }) }}</span>
        <button type="button" :class="[PAGE_BUTTON, 'inline-flex']" :disabled="page === pageCount" :aria-label="t('app.ui.table.next')" @click="goTo(page + 1)">
          <svg class="size-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
        </button>
      </div>
    </nav>
  </div>
</template>

<style scoped>
/* Skeleton rows: soft bars with a light passing over them. */
.skeleton-bar {
  background: linear-gradient(90deg, var(--line) 0%, color-mix(in srgb, var(--line) 40%, transparent) 50%, var(--line) 100%);
  background-size: 200% 100%;
  animation: skeleton 1.1s ease-in-out infinite;
}
@keyframes skeleton {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

/*
 * Rows of a new page fade up one after another; after a sort the rows that stay glide to their
 * new places (FLIP, by TransitionGroup) while the newcomers fade in. Rows that go leave at once,
 * out of the layout, so the others are measured where they really end up.
 */
.table-row-enter-active {
  transition: opacity 220ms ease-out, transform 260ms var(--ease-glide);
  transition-delay: var(--row-delay, 0ms);
}
.table-row-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.table-row-leave-active {
  display: none;
}
.table-row-move {
  position: relative;
  z-index: 1;
  background-color: var(--paper);
  transition: transform 340ms var(--ease-glide);
}
@media print {
  .table-row-enter-active,
  .table-row-enter-from { opacity: 1; transform: none; transition: none; }
}
</style>
