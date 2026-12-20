<script setup lang="ts">
import { Plus, X } from 'lucide-vue-next'
import { z } from 'zod'
import { DAY_END, DAY_START, reportDefinition, type ReportDefinition, type ReportFilter, type ReportSource } from '#shared/schemas/reports'
import type { ReportSourceInfo, SavedReport } from '#shared/types/reports'
import { formatPeriod } from '#shared/utils/dates'
import type { PeriodPreset } from '~/utils/reports'

definePageMeta({ can: 'reports.run' })
useHead({ title: () => t('reports.title') })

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
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const wholeDays = { fromTime: DAY_START, toTime: DAY_END }
const schema = z.object({ name: z.string(), definition: reportDefinition, from: z.string(), to: z.string(), fromTime: z.string(), toTime: z.string() })
  .superRefine((p, ctx) => {
    if (!DAY.test(p.from)) ctx.addIssue({ code: 'custom', message: t('reports.validation.date'), path: ['from'] })
    if (!DAY.test(p.to)) ctx.addIssue({ code: 'custom', message: t('reports.validation.date'), path: ['to'] })
    if (!TIME.test(p.fromTime)) ctx.addIssue({ code: 'custom', message: t('reports.validation.time'), path: ['fromTime'] })
    if (!TIME.test(p.toTime)) ctx.addIssue({ code: 'custom', message: t('reports.validation.time'), path: ['toTime'] })
    // On the same day it is the time that is wrong, so the message goes under the time.
    else if (`${p.from}T${p.fromTime}` > `${p.to}T${p.toTime}`) ctx.addIssue({ code: 'custom', message: t('reports.validation.endBeforeStart'), path: [p.from === p.to ? 'toTime' : 'to'] })
  })
const form = useForm(schema, { name: t('reports.setup.newReport'), definition: blankDefinition(), ...periodFor('this'), ...wholeDays }, async (data) => {
  const query: Record<string, string> = { from: data.from, to: data.to, name: data.name }
  // Times travel only when they narrow the days, so a whole-days link stays short.
  if (data.fromTime !== DAY_START) query['fromTime'] = data.fromTime
  if (data.toTime !== DAY_END) query['toTime'] = data.toTime
  const savedOne = saved.value.find((r) => r.id === selectedId.value)
  if (savedOne && !dirty.value) query['report'] = savedOne.id
  else query['def'] = encodeDefinition(data.definition)
  if (selectedId.value !== 'new') query['from_report'] = selectedId.value
  await navigateTo({ path: '/reports/result', query })
})
const v = form.values as { name: string; definition: ReportDefinition; from: string; to: string; fromTime: string; toTime: string }
watch(preset, (p) => { if (p !== 'custom') Object.assign(v, periodFor(p), wholeDays) })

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
  // A saved report that is already open stays as it is; "Новий звіт" always starts again from a blank sheet.
  if (id === selectedId.value && (id !== 'new' || !dirty.value)) return
  if (dirty.value && !(await confirm({ title: t('reports.setup.discard.title'), text: t('reports.setup.discard.text'), confirmLabel: t('reports.setup.discard.confirm'), cancelLabel: t('reports.setup.discard.stay'), danger: true }))) return
  const r = saved.value.find((x) => x.id === id)
  if (r) load(r.id, r.definition, r.name)
  else load('new', blankDefinition(), t('reports.setup.newReport'))
}

// Coming back from the results page restores what was run.
onMounted(() => {
  const from = typeof route.query['from'] === 'string' ? route.query['from'] : null
  const to = typeof route.query['to'] === 'string' ? route.query['to'] : null
  const time = (k: string, fallback: string) => (typeof route.query[k] === 'string' ? route.query[k] : fallback)
  if (from && to) { preset.value = 'custom'; Object.assign(v, { from, to, fromTime: time('fromTime', DAY_START), toTime: time('toTime', DAY_END) }) }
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

const columnLabel = (key: string) => columnOf(key)?.label ?? key
const removeColumn = (key: string) => { v.definition.columns = v.definition.columns.filter((k) => k !== key) }
const pickerOpen = ref(false)
const filterOpen = ref(false)
const saveOpen = ref(false)
const addFilter = (f: ReportFilter) => { v.definition.filters = [...v.definition.filters, f] }
const removeFilter = (i: number) => { v.definition.filters = v.definition.filters.filter((_, j) => j !== i) }
const filterText = (f: ReportFilter) => {
  const c = columnOf(f.column)
  const word = (x: unknown) => c?.options?.find((o) => o.value === String(x))?.label ?? String(x)
  const value = f.op === 'empty' || f.op === 'notEmpty' ? '' : Array.isArray(f.value) ? ` ${f.value.map(word).join(', ')}` : ` ${word(f.value)}`
  return `${c?.label ?? f.column} ${t(`reports.ops.${f.op}`)}${value}`
}
const groupOptions = computed(() => [{ value: '', label: t('reports.setup.noGrouping') }, ...(source.value?.columns ?? []).filter((c) => c.kind === 'text').map((c) => ({ value: c.key, label: `${c.group}: ${c.label}` }))])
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
    form.formError.value = apiErrors(error)[0]?.message ?? genericError()
  }
}
async function archive() {
  const r = selectedSaved.value
  if (!r || r.builtIn) return
  if (!(await confirm({ title: t('reports.setup.archiveConfirm.title'), text: t('reports.setup.archiveConfirm.text', { name: r.name }), confirmLabel: t('reports.setup.archiveConfirm.confirm'), danger: true }))) return
  const result = await $fetch<{ message: string }>(`/api/reports/${r.id}/archive`, { method: 'POST' })
  toast.success(result.message)
  await refreshSaved()
  load('new', blankDefinition(), t('reports.setup.newReport'))
}
/** "Списання", or "Списання, готовий" for a built-in report. */
const savedSubtitle = (r: SavedReport) => {
  const source = t(`reports.sources.${r.definition.source}.label`)
  return r.builtIn ? t('reports.setup.builtIn', { source }) : source
}
const presets = computed(() => [
  { value: 'this', label: t('reports.setup.presets.this') },
  { value: 'last', label: t('reports.setup.presets.last') },
  { value: 'custom', label: t('reports.setup.presets.custom') },
])
</script>

<template>
  <AppPage :title="t('reports.title')">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="choose('new')"><Plus :size="20" :stroke-width="2" aria-hidden="true" />{{ t('reports.setup.newReport') }}</UiButton>
    </template>
    <div class="grid items-start gap-6 lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)]">
      <nav :aria-label="t('reports.setup.savedTitle')" class="flex min-w-0 flex-col gap-2">
        <h2 class="text-[13px] text-muted">{{ t('reports.setup.savedTitle') }}</h2>
        <UiOptionCard
          v-for="r in saved"
          :key="r.id"
          :title="r.name"
          :subtitle="savedSubtitle(r)"
          :selected="r.id === selectedId"
          :aria-current="r.id === selectedId ? 'true' : undefined"
          @click="choose(r.id)"
        />
      </nav>

      <form class="flex min-w-0 flex-col gap-6 rounded-2xl border border-line px-5 py-5 sm:px-6" novalidate @submit.prevent="form.submit">
        <header class="flex flex-wrap items-center gap-x-3">
          <h2 class="mr-auto min-w-0 truncate text-2xl font-semibold" :title="v.name">{{ v.name }}</h2>
          <!-- Always takes its place (only hidden while nothing changed), so the form below never jumps when it appears. -->
          <span class="text-[13px] leading-[18px] text-muted" :class="{ invisible: !dirty }">{{ t('reports.setup.unsaved') }}</span>
        </header>
        <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>

        <UiField v-slot="f" :label="t('reports.setup.source')">
          <UiChoiceCards :id="f.id" v-model="sourceModel" :label="t('reports.setup.source')" min="220px" :options="catalog.map((s) => ({ value: s.key, label: s.label, description: s.description }))" />
        </UiField>

        <div class="flex flex-col gap-3">
          <UiField v-slot="f" :label="t('reports.setup.period')" :help="t('reports.setup.periodHelp')">
            <UiSegmented :id="f.id" v-model="preset" :label="t('reports.setup.period')" :options="presets" />
          </UiField>
          <!-- Each end on its own line, the day and then the time: 00:00 to 23:59 is whole days. -->
          <div v-if="preset === 'custom'" class="grid max-w-md grid-cols-[minmax(0,1fr)_8.5rem] gap-x-3 gap-y-4">
            <UiField v-slot="f" :label="t('reports.setup.from')" :error="form.errors.value['from']"><UiInput :id="f.id" v-model="v.from" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
            <UiField v-slot="f" :label="t('reports.setup.fromTime')" :error="form.errors.value['fromTime']"><UiInput :id="f.id" v-model="v.fromTime" type="time" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
            <UiField v-slot="f" :label="t('reports.setup.to')" :error="form.errors.value['to']"><UiInput :id="f.id" v-model="v.to" type="date" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
            <UiField v-slot="f" :label="t('reports.setup.toTime')" :error="form.errors.value['toTime']"><UiInput :id="f.id" v-model="v.toTime" type="time" :invalid="f.invalid" :aria-describedby="f.describedBy" /></UiField>
          </div>
          <p v-else class="text-[15px] text-muted">{{ formatPeriod(v.from, v.to) }}</p>
        </div>

        <section aria-labelledby="fields-title" class="flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <h3 id="fields-title" class="mr-auto text-sm font-medium">{{ t('reports.setup.fields') }}</h3>
            <UiButton size="sm" variant="quiet" class="h-10" @click="pickerOpen = true">{{ t('reports.setup.addField') }}</UiButton>
          </div>
          <UiSortableList v-model:items="v.definition.columns" :label="t('reports.setup.fieldsLabel')" :item-key="(key) => key" :item-label="columnLabel">
            <template #default="{ item: key }">
              <span class="block truncate" :title="columnLabel(key)">
                <span class="text-muted">{{ columnOf(key)?.group ?? t('reports.setup.missingField') }}:</span> {{ columnLabel(key) }}
              </span>
            </template>
            <template #actions="{ item: key }">
              <button type="button" class="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-danger" :aria-label="t('reports.setup.removeField', { name: columnLabel(key) })" @click="removeColumn(key)"><X :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
            </template>
            <template #empty>{{ t('reports.setup.noFields') }}</template>
          </UiSortableList>
          <p v-if="form.errors.value['definition.columns']" class="text-sm font-medium text-danger">{{ form.errors.value['definition.columns'] }}</p>
        </section>

        <section aria-labelledby="filters-title" class="flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <h3 id="filters-title" class="mr-auto text-sm font-medium">{{ t('reports.setup.filters') }}</h3>
            <UiButton size="sm" variant="quiet" class="h-10" @click="filterOpen = true">{{ t('reports.setup.addFilter') }}</UiButton>
          </div>
          <p v-if="!v.definition.filters.length" class="text-[15px] text-muted">{{ t('reports.setup.noFilters') }}</p>
          <ul v-else class="flex flex-col divide-y divide-line rounded-xl border border-line">
            <li v-for="(flt, i) in v.definition.filters" :key="i" class="flex min-h-12 items-center gap-2 py-1 pr-1 pl-4">
              <span class="min-w-0 flex-1 truncate" :title="filterText(flt)">{{ filterText(flt) }}</span>
              <button type="button" class="grid size-11 place-items-center rounded-lg text-muted hover:bg-sheet hover:text-danger" :aria-label="t('reports.setup.removeFilter', { filter: filterText(flt) })" @click="removeFilter(i)"><X :size="18" :stroke-width="1.75" aria-hidden="true" /></button>
            </li>
          </ul>
        </section>

        <UiField v-slot="f" :label="t('reports.setup.groupBy')">
          <UiSelect :id="f.id" v-model="groupModel" :options="groupOptions" class="max-w-md" :aria-describedby="f.describedBy" />
        </UiField>

        <footer class="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          <UiButton v-if="selectedSaved && !selectedSaved.builtIn" variant="quiet" size="sm" class="mr-auto h-11 text-danger" @click="archive">{{ t('reports.setup.archive') }}</UiButton>
          <UiButton size="sm" class="h-11" @click="saveOpen = true">{{ selectedSaved && !selectedSaved.builtIn ? t('reports.setup.saveChanges') : t('reports.setup.saveAsNew') }}</UiButton>
          <UiButton type="submit" variant="primary" size="sm" class="h-11">{{ t('reports.setup.run') }}</UiButton>
        </footer>
      </form>
    </div>

    <ReportsColumnPicker v-model:open="pickerOpen" :columns="source?.columns ?? []" :chosen="v.definition.columns" @done="(keys) => (v.definition.columns = keys)" />
    <ReportsFilterEditor v-model:open="filterOpen" :columns="source?.columns ?? []" @add="addFilter" />
    <ReportsSaveDialog v-model:open="saveOpen" :name="selectedSaved?.builtIn ? t('reports.setup.copyName', { name: v.name }) : v.name" @save="save" />
  </AppPage>
</template>
