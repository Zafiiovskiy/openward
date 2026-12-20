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
const archived = computed(() => rows.value.filter((d) => d.archived))
/** The active fields in the order people drag them to; saved once a drag settles. */
const order = ref<FieldDef[]>([])
watch(() => rows.value.filter((d) => !d.archived), (list) => { order.value = list }, { immediate: true })
const saveOrder = (list: FieldDef[]) => post('/api/fields/order', { object: object.value, ids: list.map((d) => d.id) })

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

const actions = (def: FieldDef): MenuItem[] => def.archived
  ? [
      { label: t('common.restore'), select: () => post(`/api/fields/${def.id}/archive`, { archived: false }) },
      ...(auth.can('config.delete') ? [{ label: t('common.deleteForever'), danger: true, select: () => remove(def) }] : []),
    ]
  : [
      { label: t('common.change'), select: () => edit(def) },
      { label: t('common.archive'), danger: true, select: () => archive(def) },
    ]

/** One line on how the field behaves: required or when, shown when, asked on admission, in the list, personal. */
const summary = (d: FieldDef) => [
  d.required ? t('fields.page.summary.required') : d.requiredWhen && t('fields.page.summary.requiredWhen', { condition: describeCondition(d.requiredWhen, rows.value) }),
  d.visibleWhen && t('fields.page.marks.visibleWhen', { condition: describeCondition(d.visibleWhen, rows.value) }),
  d.askOnAdmit && t('fields.page.marks.askOnAdmit'),
  d.showInList && t(d.object === 'drug' ? 'fields.page.marks.underName' : 'fields.page.marks.inList'),
  d.personal && t('fields.page.marks.personal'),
].filter(Boolean).join('; ')
const kind = (d: FieldDef) => `${t(FIELD_TYPE_LABEL[d.type])} · ${d.section}`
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
      <UiSortableList v-model:items="order" :label="t('fields.page.orderLabel')" :item-key="(d) => d.id" :item-label="(d) => d.label" @reordered="saveOrder">
        <template #default="{ item: d }">
          <div class="flex min-w-0 flex-col gap-1 py-1.5 pl-1 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:items-center md:gap-6">
            <button type="button" class="flex min-w-0 flex-col rounded-lg text-left" :aria-label="t('fields.page.editField', { label: d.label })" @click="edit(d)">
              <span class="truncate font-semibold" :title="d.label">{{ d.label }}</span>
              <span class="truncate text-[13px] leading-[18px] text-muted">{{ d.key }}</span>
            </button>
            <span class="flex min-w-0 flex-col">
              <span class="truncate text-[15px]" :title="kind(d)">{{ kind(d) }}</span>
              <span class="truncate text-[13px] leading-[18px] text-muted" :title="summary(d)">{{ summary(d) || t('fields.page.summary.optional') }}</span>
            </span>
          </div>
        </template>
        <template #actions="{ item: d }">
          <UiMenu :label="t('fields.page.rowActions', { label: d.label })" :items="actions(d)" />
        </template>
        <template #empty>{{ t('fields.page.empty') }}</template>
      </UiSortableList>

      <section v-if="archived.length" aria-labelledby="fields-archive" class="mt-4 flex flex-col gap-2">
        <h2 id="fields-archive" class="text-[17px] leading-6 font-semibold">{{ t('fields.page.archiveTitle') }}</h2>
        <p class="text-[15px] text-muted">{{ t('fields.page.archiveText') }}</p>
        <ul class="flex flex-col divide-y divide-line rounded-xl border border-line">
          <li v-for="d in archived" :key="d.id" class="flex min-h-12 min-w-0 items-center gap-3 py-1 pr-1 pl-4">
            <span class="flex min-w-0 flex-1 flex-col text-muted">
              <span class="truncate font-semibold" :title="d.label">{{ d.label }}</span>
              <span class="truncate text-[13px] leading-[18px]">{{ d.key }} · {{ kind(d) }}</span>
            </span>
            <UiMenu :label="t('fields.page.rowActions', { label: d.label })" :items="actions(d)" />
          </li>
        </ul>
      </section>
    </div>

    <SettingsFieldEditor v-model:open="editorOpen" :object="object" :field="editing" :siblings="rows" @saved="fieldDefs.refresh()" />
    <SettingsTemplates v-model:open="templatesOpen" @applied="fieldDefs.refresh()" />
  </AppPage>
</template>
