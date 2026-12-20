<script setup lang="ts" generic="Row">
import type { Column } from '~/utils/table'

/**
 * The one table used across OpenWard: beds list, patients, stock, journal, reports.
 * Real <table> markup; a row becomes a link with `rowTo`, optional groups with `groupBy`,
 * and any cell can be replaced through a `#cell-<key>` slot.
 */
const props = defineProps<{
  caption: string
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  rowTo?: (row: Row) => string | undefined
  groupBy?: (row: Row) => string
  rowClass?: (row: Row) => string | undefined
  emptyText?: string
  minWidth?: string
}>()

const groups = computed(() => {
  if (!props.groupBy) return [{ label: '', rows: props.rows }]
  const byLabel = new Map<string, Row[]>()
  for (const row of props.rows) {
    const label = props.groupBy(row)
    const list = byLabel.get(label) ?? []
    list.push(row)
    byLabel.set(label, list)
  }
  return [...byLabel].map(([label, rows]) => ({ label, rows }))
})
</script>

<template>
  <div class="relative overflow-x-auto print:overflow-visible">
    <table class="w-full border-separate print:!min-w-0 print:text-[11px] print:leading-4 border-spacing-0 rounded-xl border border-line text-[15px] leading-[22px] tabular-nums" :style="{ minWidth }">
      <caption class="sr-only">{{ caption }}</caption>
      <colgroup>
        <col v-for="column in columns" :key="column.key" :style="{ width: column.width }">
      </colgroup>
      <thead>
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            class="border-b border-line bg-sheet px-4 py-2.5 text-sm leading-[18px] font-medium whitespace-nowrap text-muted first:rounded-tl-xl last:rounded-tr-xl"
            :class="column.align === 'right' ? 'text-right' : 'text-left'"
          >
            <span :class="column.srOnly && 'sr-only'">{{ column.label }}</span>
          </th>
        </tr>
      </thead>
      <tbody v-for="group in groups" :key="group.label">
        <tr v-if="group.label">
          <th :colspan="columns.length" scope="rowgroup" class="px-4 pt-4 pb-1.5 text-left text-[17px] font-semibold">
            <slot name="group" :label="group.label" :rows="group.rows">{{ group.label }}</slot>
          </th>
        </tr>
        <tr v-for="row in group.rows" :key="rowKey(row)" class="relative hover:bg-sheet" :class="rowClass?.(row)">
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
      </tbody>
      <tbody v-if="!rows.length">
        <tr>
          <td :colspan="columns.length" class="px-4 py-8 text-center text-muted">{{ emptyText ?? t('app.ui.table.empty') }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
