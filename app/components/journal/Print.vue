<script setup lang="ts">
import type { JournalRow } from '#shared/types/administrations'
import { formatDay, localDate } from '#shared/utils/dates'

/**
 * The journal as the paper journal: hospital and ward, the day, numbered lines, who signed
 * and who witnessed. Shown only when printing. A corrected line is struck through with its
 * correction right under it, as a correction is made on paper.
 */
const { rows, date, controlledOnly = false } = defineProps<{ rows: JournalRow[]; date: string; controlledOnly?: boolean }>()
const { data: ward } = await useFetch('/api/ward/info', { default: () => ({ name: '', hospital: null as string | null }) })
const pad = (n: number) => String(n).padStart(2, '0')
const time = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
const printedAt = computed(() => { const d = new Date(); return `${formatDay(localDate(d))} ${time(d.toISOString())}` })
/** Oldest first, as the paper journal is written; each correction stays under its line. */
const lines = computed(() => {
  const groups: JournalRow[][] = []
  for (const r of rows) (r.correctsId && groups.length ? groups[groups.length - 1]! : groups[groups.push([]) - 1]!).push(r)
  return groups.reverse().flat()
})
</script>

<template>
  <section class="journal-print hidden print:block" aria-hidden="true">
    <p v-if="ward.hospital" class="text-center text-[11pt]">{{ ward.hospital }}</p>
    <p class="text-center text-[11pt]">{{ ward.name }}</p>
    <h1 class="mt-2 text-center text-[14pt] font-bold">{{ controlledOnly ? 'Журнал обліку наркотичних засобів' : 'Журнал списання лікарських засобів' }}</h1>
    <p class="mb-3 text-center text-[11pt]">за {{ formatDay(date) }}</p>
    <table>
      <thead>
        <tr>
          <th>№</th><th>Час</th><th>Пацієнт</th><th>№ історії</th><th>Ліжко</th><th>Препарат</th><th>Кількість</th><th>Списала</th><th>Свідок</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in lines" :key="r.id" :class="r.correctedAt && 'struck'">
          <td>{{ i + 1 }}</td>
          <td>{{ time(r.givenAt) }}</td>
          <td>{{ r.patientName }}</td>
          <td>{{ r.historyNo }}</td>
          <td>{{ r.bed }}</td>
          <td>
            {{ r.drug }}<template v-if="r.drugDetail">, {{ r.drugDetail }}</template>
            <div v-if="r.original" class="note">Виправлення запису {{ time(r.original.recordedAt) }}: {{ r.original.quantity }} → {{ r.quantity }}. {{ r.reason }}</div>
          </td>
          <td>{{ r.quantity }} {{ r.unit }}</td>
          <td>{{ r.signedBy }}</td>
          <td>{{ r.witness ?? '' }}</td>
        </tr>
        <tr v-if="!rows.length"><td colspan="9" class="text-center">Записів немає</td></tr>
      </tbody>
    </table>
    <p class="mt-4 text-[9pt]">Сформовано в OpenWard {{ printedAt }}. Кожен запис підписано PIN-кодом того, хто списав{{ controlledOnly ? ', і свідка' : '' }}.</p>
    <p class="mt-6 text-[11pt]">Старша медсестра ________________________ (підпис)</p>
  </section>
</template>

<style scoped>
/* Paper is always black on white, whatever the screen theme (the night theme's ink is light). */
.journal-print { color: black; font-size: 10pt; }
.journal-print table { width: 100%; border-collapse: collapse; }
.journal-print th, .journal-print td { border: 0.5pt solid black; padding: 2pt 4pt; text-align: left; vertical-align: top; }
.journal-print th { font-weight: 600; }
.journal-print .struck td { text-decoration: line-through; }
.journal-print .note { font-size: 8.5pt; text-decoration: none; }
</style>
