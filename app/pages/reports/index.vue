<script setup lang="ts">
import { ArrowDown, ArrowUp, X } from 'lucide-vue-next'
import { z } from 'zod'
import { reportDefinition, type ReportDefinition, type ReportFilter, type ReportSource } from '#shared/schemas/reports'
import type { ReportSourceInfo, SavedReport } from '#shared/types/reports'
import { formatDay } from '#shared/utils/dates'
import type { PeriodPreset } from '~/utils/reports'

definePageMeta({ can: 'reports.run' })
useHead({ title: 'Звіти' })

/**
 * Set up a report: pick a saved one (or start a new one), choose what one row is, the fields,
 * filters and grouping, and the period, then "Сформувати звіт" opens the results page.
 */
const route = useRoute()
const toast = useToast()
const { confirm } = useConfirm()
const [{ data: catalog }, { data: saved, refresh: refreshSaved }] = await Promise.all([
  useFetch('/api/reports/catalog', { default: () => [] as ReportSourceInfo[] }),
  useFetch('/api/reports', { default: () => [] as SavedReport[] }),
])

const DEFAULTS: Record<ReportSource, string[]> = {
  administrations: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'drug.name', 'dose.quantity', 'dose.unit', 'dose.signer'],
  stock: ['drug.name', 'drug.unit', 'stock.opening', 'stock.received', 'stock.writtenOff', 'stock.closing'],
  stays: ['patient.name', 'patient.historyNo', 'stay.admittedAt', 'stay.endedAt', 'stay.status'],
}
const blankDefinition = (source: ReportSource = 'administrations'): ReportDefinition => ({ source, columns: [...DEFAULTS[source]], filters: [], groupBy: null })

const preset = ref<PeriodPreset>('this')
const selectedId = ref<string>('new')
const schema = z.object({ name: z.string(), definition: reportDefinition, from: z.string(), to: z.string() })
  .refine((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.from), { message: 'Вкажіть дату', path: ['from'] })
  .refine((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.to), { message: 'Вкажіть дату', path: ['to'] })
  .refine((p) => p.from <= p.to, { message: 'Кінець не може бути раніше початку', path: ['to'] })
const form = useForm(schema, { name: 'Новий звіт', definition: blankDefinition(), ...periodFor('this') }, async (data) => {
  const query: Record<string, string> = { from: data.from, to: data.to, name: data.name }
  const savedOne = saved.value.find((r) => r.id === selectedId.value)
  if (savedOne && !dirty.value) query['report'] = savedOne.id
  else query['def'] = encodeDefinition(data.definition)
  if (selectedId.value !== 'new') query['from_report'] = selectedId.value
  await navigateTo({ path: '/reports/result', query })
})
const v = form.values as { name: string; definition: ReportDefinition; from: string; to: string }
watch(preset, (p) => { if (p !== 'custom') Object.assign(v, periodFor(p)) })

const loaded = ref(JSON.stringify(v.definition))
const dirty = computed(() => JSON.stringify(v.definition) !== loaded.value)

function load(id: string, definition: ReportDefinition, name: string) {
  selectedId.value = id
  v.definition = JSON.parse(JSON.stringify(definition)) as ReportDefinition
  v.name = name
  loaded.value = JSON.stringify(v.definition)
  form.errors.value = {}
}
async function choose(id: string) {
  if (id === selectedId.value) return
  if (dirty.value && !(await confirm({ title: 'Скасувати зміни?', text: 'Зміни в цьому звіті не збережуться.', confirmLabel: 'Скасувати зміни', cancelLabel: 'Залишитися', danger: true }))) return
  const r = saved.value.find((x) => x.id === id)
  if (r) load(r.id, r.definition, r.name)
  else load('new', blankDefinition(), 'Новий звіт')
}

// Coming back from the results page restores what was run.
onMounted(() => {
  const from = typeof route.query['from'] === 'string' ? route.query['from'] : null
  const to = typeof route.query['to'] === 'string' ? route.query['to'] : null
  if (from && to) { preset.value = 'custom'; Object.assign(v, { from, to }) }
  const id = typeof route.query['report'] === 'string' ? route.query['report'] : typeof route.query['from_report'] === 'string' ? route.query['from_report'] : null
  const r = id ? saved.value.find((x) => x.id === id) : undefined
  if (r) load(r.id, r.definition, r.name)
  const def = typeof route.query['def'] === 'string' ? reportDefinition.safeParse(decodeDefinition(route.query['def'])) : null
  if (def?.success) { v.definition = def.data; if (typeof route.query['name'] === 'string') v.name = route.query['name'] }
})

const source = computed(() => catalog.value.find((s) => s.key === v.definition.source))
const columnOf = (key: string) => source.value?.columns.find((c) => c.key === key)
const sourceModel = computed({
  get: () => v.definition.source,
  set: (s: ReportSource) => { if (s !== v.definition.source) v.definition = blankDefinition(s) },
})
const selectedSaved = computed(() => saved.value.find((r) => r.id === selectedId.value))

function move(i: number, by: -1 | 1) {
  const cols = [...v.definition.columns]
  const j = i + by
  if (j < 0 || j >= cols.length) return
  ;[cols[i], cols[j]] = [cols[j]!, cols[i]!]
  v.definition.columns = cols
}
const removeColumn = (key: string) => { v.definition.columns = v.definition.columns.filter((k) => k !== key) }
const pickerOpen = ref(false)
const filterOpen = ref(false)
const saveOpen = ref(false)
const addFilter = (f: ReportFilter) => { v.definition.filters = [...v.definition.filters, f] }
const removeFilter = (i: number) => { v.definition.filters = v.definition.filters.filter((_, j) => j !== i) }
const OP_TEXT: Record<ReportFilter['op'], string> = { eq: '=', neq: '≠', in: 'одне з', notEmpty: 'заповнено', empty: 'не заповнено' }
const filterText = (f: ReportFilter) => {
  const c = columnOf(f.column)
  const word = (x: unknown) => c?.options?.find((o) => o.value === String(x))?.label ?? String(x)
  const value = f.op === 'empty' || f.op === 'notEmpty' ? '' : Array.isArray(f.value) ? ` ${f.value.map(word).join(', ')}` : ` ${word(f.value)}`
  return `${c?.label ?? f.column} ${OP_TEXT[f.op]}${value}`
}
const groupOptions = computed(() => [{ value: '', label: 'Без групування' }, ...(source.value?.columns ?? []).filter((c) => c.kind === 'text').map((c) => ({ value: c.key, label: `${c.group}: ${c.label}` }))])
const groupModel = computed({ get: () => v.definition.groupBy ?? '', set: (g: string) => { v.definition.groupBy = g || null } })

async function save(name: string) {
  const mine = selectedSaved.value && !selectedSaved.value.builtIn
  try {
    const result = mine
      ? await $fetch<{ id: string; message: string }>(`/api/reports/${selectedSaved.value!.id}`, { method: 'PATCH', body: { name, definition: v.definition } })
      : await $fetch<{ id: string; message: string }>('/api/reports', { method: 'POST', body: { name, definition: v.definition } })
    toast.success(result.message)
    await refreshSaved()
    load(result.id, v.definition, name)
  } catch (error) {
    form.formError.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  }
}
async function archive() {
  const r = selectedSaved.value
  if (!r || r.builtIn) return
  if (!(await confirm({ title: 'Прибрати звіт?', text: `«${r.name}» зникне зі списку збережених. Його можна створити знову.`, confirmLabel: 'Прибрати', danger: true }))) return
  const result = await $fetch<{ message: string }>(`/api/reports/${r.id}/archive`, { method: 'POST' })
  toast.success(result.message)
  await refreshSaved()
  load('new', blankDefinition(), 'Новий звіт')
}
const SOURCE_SHORT: Record<ReportSource, string> = { administrations: 'Списання', stock: 'Рух складу', stays: 'Перебування' }
</script>

<template>
  <AppPage title="Звіти">
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)]">
      <nav aria-label="Збережені звіти" class="flex min-w-0 flex-col gap-2">
        <h2 class="text-[13px] text-muted">Збережені звіти</h2>
        <UiOptionCard
          v-for="r in saved"
          :key="r.id"
          :title="r.name"
          :subtitle="`${SOURCE_SHORT[r.definition.source]}${r.builtIn ? ', готовий' : ''}`"
          :selected="r.id === selectedId"
          :aria-current="r.id === selectedId ? 'true' : undefined"
          @click="choose(r.id)"
        />
        <UiOptionCard title="Новий звіт" subtitle="З чистого аркуша" :selected="selectedId === 'new'" @click="choose('new')" />
      </nav>

      <form class="flex min-w-0 flex-col gap-6 rounded-2xl border border-line px-5 py-5 sm:px-6" novalidate @submit.prevent="form.submit">
        <header class="flex flex-wrap items-center gap-3">
          <h2 class="mr-auto min-w-0 truncate text-2xl font-semibold" :title="v.name">{{ v.name }}</h2>
          <span v-if="dirty" class="text-[13px] text-muted">є незбережені зміни</span>
        </header>
        <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>

        <UiField v-slot="f" label="Що звітуємо">
          <UiChoiceCards :id="f.id" v-model="sourceModel" label="Що звітуємо" min="220px" :options="catalog.map((s) => ({ value: s.key, label: s.label, description: s.description }))" />
        </UiField>

        <div class="flex flex-col gap-3">
          <UiField v-slot="f" label="Період" help="Обирається під час запуску, у звіті не зберігається.">
            <UiSegmented :id="f.id" v-model="preset" label="Період" :options="[{ value: 'this', label: 'Цей місяць' }, { value: 'last', label: 'Минулий місяць' }, { value: 'custom', label: 'Свій період' }]" />
          </UiField>
          <div v-if="preset === 'custom'" class="grid max-w-md gap-4 sm:grid-cols-2">
            <UiField v-slot="f" label="З" :error="form.errors.value['from']"><UiInput :id="f.id" v-model="v.from" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
            <UiField v-slot="f" label="По" :error="form.errors.value['to']"><UiInput :id="f.id" v-model="v.to" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
          </div>
          <p v-else class="text-[15px] text-muted">{{ formatDay(v.from) }} – {{ formatDay(v.to) }}</p>
        </div>

        <section aria-labelledby="fields-title" class="flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <h3 id="fields-title" class="mr-auto text-sm font-medium">Поля</h3>
            <UiButton size="sm" variant="quiet" class="h-10" @click="pickerOpen = true">Додати поле</UiButton>
          </div>
          <ol class="flex flex-col divide-y divide-line rounded-xl border border-line">
            <li v-for="(key, i) in v.definition.columns" :key="key" class="flex min-h-12 items-center gap-2 py-1 pr-1 pl-4">
              <span class="min-w-0 flex-1 truncate" :title="columnOf(key)?.label ?? key">
                <span class="text-muted">{{ columnOf(key)?.group ?? 'Поля немає' }}:</span> {{ columnOf(key)?.label ?? key }}
              </span>
              <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:bg-sheet disabled:opacity-30" :disabled="i === 0" :aria-label="`Вище: ${columnOf(key)?.label ?? key}`" @click="move(i, -1)"><ArrowUp :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
              <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:bg-sheet disabled:opacity-30" :disabled="i === v.definition.columns.length - 1" :aria-label="`Нижче: ${columnOf(key)?.label ?? key}`" @click="move(i, 1)"><ArrowDown :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
              <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-danger" :aria-label="`Прибрати поле: ${columnOf(key)?.label ?? key}`" @click="removeColumn(key)"><X :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
            </li>
            <li v-if="!v.definition.columns.length" class="px-4 py-3 text-muted">Додайте поля, які мають бути у звіті.</li>
          </ol>
          <p v-if="form.errors.value['definition.columns']" class="text-sm font-medium text-danger">{{ form.errors.value['definition.columns'] }}</p>
        </section>

        <section aria-labelledby="filters-title" class="flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <h3 id="filters-title" class="mr-auto text-sm font-medium">Фільтри</h3>
            <UiButton size="sm" variant="quiet" class="h-10" @click="filterOpen = true">Додати фільтр</UiButton>
          </div>
          <p v-if="!v.definition.filters.length" class="text-[15px] text-muted">Без фільтрів: усі записи за період.</p>
          <ul v-else class="flex flex-col divide-y divide-line rounded-xl border border-line">
            <li v-for="(flt, i) in v.definition.filters" :key="i" class="flex min-h-12 items-center gap-2 py-1 pr-1 pl-4">
              <span class="min-w-0 flex-1 truncate" :title="filterText(flt)">{{ filterText(flt) }}</span>
              <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-danger" :aria-label="`Прибрати фільтр: ${filterText(flt)}`" @click="removeFilter(i)"><X :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
            </li>
          </ul>
        </section>

        <UiField v-slot="f" label="Групувати">
          <UiSelect :id="f.id" v-model="groupModel" :options="groupOptions" class="max-w-md" :aria-describedby="f.describedBy" />
        </UiField>

        <footer class="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          <UiButton v-if="selectedSaved && !selectedSaved.builtIn" variant="quiet" size="sm" class="mr-auto h-11 text-danger" @click="archive">Прибрати звіт</UiButton>
          <UiButton size="sm" class="h-11" @click="saveOpen = true">{{ selectedSaved && !selectedSaved.builtIn ? 'Зберегти зміни' : 'Зберегти як новий' }}</UiButton>
          <UiButton type="submit" variant="primary" size="sm" class="h-11">Сформувати звіт</UiButton>
        </footer>
      </form>
    </div>

    <ReportsColumnPicker v-model:open="pickerOpen" :columns="source?.columns ?? []" :chosen="v.definition.columns" @done="(keys) => (v.definition.columns = keys)" />
    <ReportsFilterEditor v-model:open="filterOpen" :columns="source?.columns ?? []" @add="addFilter" />
    <ReportsSaveDialog v-model:open="saveOpen" :name="selectedSaved?.builtIn ? `${v.name} (копія)` : v.name" @save="save" />
  </AppPage>
</template>
