<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { localDate } from '#shared/utils/dates'

/**
 * One day at a time: previous and next day, the day in words ("Сьогодні, 19.12.2026"), and
 * back to today. Never goes past today. Used by the write-off journal and the Журнал дій.
 */
const date = defineModel<string>({ required: true })
const today = localDate()
const shift = (days: number) => {
  const d = new Date(`${date.value}T12:00:00`)
  d.setDate(d.getDate() + days)
  date.value = localDate(d)
}
const label = computed(() => {
  const [y, m, d] = date.value.split('-')
  const text = `${d}.${m}.${y}`
  if (date.value === today) return `Сьогодні, ${text}`
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return date.value === localDate(yesterday) ? `Вчора, ${text}` : text
})
</script>

<template>
  <div role="group" aria-label="День" class="flex flex-wrap items-center gap-2">
    <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Попередній день" @click="shift(-1)">
      <ChevronLeft :size="20" :stroke-width="1.75" aria-hidden="true" />
    </UiButton>
    <span class="min-w-48 text-center text-[17px] font-semibold tabular-nums" aria-live="polite">{{ label }}</span>
    <UiButton size="sm" class="h-11 w-11 px-0" aria-label="Наступний день" :disabled="date >= today" @click="shift(1)">
      <ChevronRight :size="20" :stroke-width="1.75" aria-hidden="true" />
    </UiButton>
    <UiButton v-if="date !== today" variant="quiet" size="sm" class="h-11" @click="date = today">Сьогодні</UiButton>
    <slot />
  </div>
</template>
