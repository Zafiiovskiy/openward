<script setup lang="ts">
import { describeCondition } from '#shared/fields/engine'
import { FIELD_OBJECT_LABEL, FIELD_OBJECTS, FIELD_TYPE_LABEL } from '#shared/fields/types'
import type { Usage, FieldDef, FieldObject } from '#shared/fields/types'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'fields.manage' })
useHead({ title: () => t('fields.page.title') })

/** Settings › Поля: what the clinic records about patients, stays and drugs. */
const toast = useToast()
const auth = useAuth()
const { confirm } = useConfirm()
const fieldDefs = useFieldDefs()
const object = ref<FieldObject>('patient')
const problem = ref('')
const editorOpen = ref(false)
const editing = ref<FieldDef | null>(null)
const templatesOpen = ref(false)

const rows = computed(() => fieldDefs.all.value.filter((d) => d.object === object.value).sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort))
const active = computed(() => rows.value.filter((d) => !d.archived))

function edit(def: FieldDef | null) {
  editing.value = def
  editorOpen.value = true
}

async function post(url: string, body: unknown) {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(url, { method: 'POST', body: body as Record<string, unknown> })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await fieldDefs.refresh()
  }
}

const inRecords = (n: number) => t('fields.page.inRecords', { count: n })
const usageOf = (def: FieldDef) => $fetch<Usage>(`/api/fields/${def.id}/usage`)

/** Archiving hides a field from forms and keeps every value; the question says how many. */
async function archive(def: FieldDef) {
  problem.value = ''
  const usage = await usageOf(def)
  const text = [
    t('fields.page.archive.text', { label: def.label }),
    usage.records && t('fields.page.archive.kept', { records: inRecords(usage.records) }),
    usage.dependents.length && t('fields.page.archive.dependents', { list: usage.dependents.join(', ') }),
    t('fields.page.archive.canRestore'),
  ].filter(Boolean).join(' ')
  if (await confirm({
    title: t('fields.page.archive.title'),
    text,
    confirmLabel: t('common.archive'),
    danger: true,
  })) await post(`/api/fields/${def.id}/archive`, { archived: true })
}

/** Permanent deletion: administrators only, from the archive, with the name typed when it holds data. */
async function remove(def: FieldDef) {
  problem.value = ''
  const usage = await usageOf(def)
  if (usage.dependents.length) {
    problem.value = t('fields.page.remove.blocked', { label: def.label, list: usage.dependents.join(', ') })
    return
  }
  const hasData = usage.records > 0 && def.type !== 'computed'
  if (!(await confirm({
    title: t('fields.page.remove.title'),
    text: hasData
      ? t('fields.page.remove.withData', { label: def.label, records: inRecords(usage.records) })
      : t('fields.page.remove.empty', { label: def.label }),
    confirmLabel: t('common.deleteForever'),
    danger: true,
    requireText: hasData ? def.label : undefined,
  }))) return
  try {
    const result = await $fetch<{ message: string }>(`/api/fields/${def.id}`, { method: 'DELETE', body: { confirm: def.label } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await fieldDefs.refresh()
  }
}

function move(def: FieldDef, by: -1 | 1) {
  const ids = active.value.map((d) => d.id as string)
  const i = ids.indexOf(def.id)
  const j = i + by
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
  return post('/api/fields/order', { object: object.value, ids })
}

const actions = (def: FieldDef): MenuItem[] => def.archived
  ? [
      { label: t('common.restore'), select: () => post(`/api/fields/${def.id}/archive`, { archived: false }) },
      ...(auth.can('config.delete') ? [{ label: t('common.deleteForever'), danger: true, select: () => remove(def) }] : []),
    ]
  : [
      { label: t('common.change'), select: () => edit(def) },
      { label: t('common.up'), select: () => move(def, -1) },
      { label: t('common.down'), select: () => move(def, 1) },
      { label: t('common.archive'), danger: true, select: () => archive(def) },
    ]

const requiredText = (d: FieldDef) => (d.required ? t('fields.page.requiredYes') : d.requiredWhen ? t('fields.page.requiredWhen', { condition: describeCondition(d.requiredWhen, rows.value) }) : '—')
const marks = (d: FieldDef) => [
  d.visibleWhen && t('fields.page.marks.visibleWhen', { condition: describeCondition(d.visibleWhen, rows.value) }),
  d.askOnAdmit && t('fields.page.marks.askOnAdmit'),
  d.showInList && t(d.object === 'drug' ? 'fields.page.marks.underName' : 'fields.page.marks.inList'),
  d.personal && t('fields.page.marks.personal'),
].filter(Boolean).join('; ')

const columns = computed(() => defineColumns<FieldDef>([
  { key: 'label', label: t('fields.page.columns.field') },
  { key: 'type', label: t('common.type'), width: '150px', value: (d) => t(FIELD_TYPE_LABEL[d.type]) },
  { key: 'section', label: t('fields.page.columns.section'), width: '170px', value: (d) => d.section, class: 'truncate' },
  { key: 'required', label: t('common.required'), width: '200px' },
  { key: 'marks', label: t('fields.page.columns.more'), width: '260px' },
  { key: 'menu', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))
const objectOptions = computed(() => FIELD_OBJECTS.map((o) => ({ value: o, label: t(FIELD_OBJECT_LABEL[o]), count: fieldDefs.of(o).length })))
</script>

<template>
  <AppPage :title="t('fields.page.title')">
    <template #actions>
      <UiButton class="h-12" @click="templatesOpen = true">{{ t('fields.page.templates') }}</UiButton>
      <UiButton variant="primary" class="h-12" @click="edit(null)">{{ t('fields.page.add') }}</UiButton>
    </template>

    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('fields.page.intro') }}</p>
      <UiSegmented v-model="object" :label="t('fields.page.whose')" :options="objectOptions" />
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable
        :caption="t('fields.page.title')"
        :columns="columns"
        :rows="rows"
        :row-key="(d) => d.id"
        :row-class="(d) => (d.archived ? 'text-muted' : undefined)"
        min-width="980px"
        :empty-text="t('fields.page.empty')"
      >
        <template #cell-label="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-semibold" :title="row.label">{{ row.label }}<span v-if="row.archived" class="font-normal"> · {{ t('fields.page.archived') }}</span></span>
            <span class="truncate text-[13px] leading-[18px] text-muted">{{ row.key }}</span>
          </span>
        </template>
        <template #cell-required="{ row }">
          <span class="line-clamp-2 text-[15px]" :title="requiredText(row)">{{ requiredText(row) }}</span>
        </template>
        <template #cell-marks="{ row }">
          <span class="line-clamp-2 text-[15px] text-muted" :title="marks(row)">{{ marks(row) || '—' }}</span>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu :label="t('fields.page.rowActions', { label: row.label })" :items="actions(row)" />
        </template>
      </UiDataTable>
    </div>

    <SettingsFieldEditor v-model:open="editorOpen" :object="object" :field="editing" :siblings="rows" @saved="fieldDefs.refresh()" />
    <SettingsTemplates v-model:open="templatesOpen" @applied="fieldDefs.refresh()" />
  </AppPage>
</template>
