<script setup lang="ts">
import { BED_LOOK_LABEL } from '#shared/fields/types'
import type { Usage, StayStatus } from '#shared/fields/types'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'fields.manage' })
useHead({ title: () => t('fields.statuses.title') })

/** Settings › Статуси: the steps a stay goes through, like a booking's statuses. */
const toast = useToast()
const auth = useAuth()
const { confirm } = useConfirm()
const statuses = useStatuses()
const problem = ref('')
const editorOpen = ref(false)
const editing = ref<StayStatus | null>(null)

const rows = computed(() => [...statuses.all.value].sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort))
const labelOf = (key: string) => statuses.all.value.find((s) => s.key === key)?.label ?? key

function edit(s: StayStatus | null) {
  editing.value = s
  editorOpen.value = true
}

const stays = (n: number) => t('fields.statuses.stays', { count: n })
const usageOf = (s: StayStatus) => $fetch<Usage>(`/api/statuses/${s.id}/usage`)

async function setArchived(s: StayStatus, archived: boolean) {
  problem.value = ''
  if (archived) {
    const usage = await usageOf(s)
    if (usage.open) {
      problem.value = t('fields.statuses.archive.openNow', { label: s.label, stays: stays(usage.open) })
      return
    }
    const text = [
      t('fields.statuses.archive.text', { label: s.label }),
      usage.records && t('fields.statuses.archive.had', { stays: stays(usage.records) }),
      usage.dependents.length && t('fields.statuses.archive.leads', { list: usage.dependents.map((d) => d.split(':')[0]).join(', ') }),
      t('fields.statuses.archive.canRestore'),
    ].filter(Boolean).join(' ')
    if (!(await confirm({
      title: t('fields.statuses.archive.title'),
      text,
      confirmLabel: t('common.archive'),
      danger: true,
    }))) return
  }
  try {
    const result = await $fetch<{ message: string }>(`/api/statuses/${s.id}/archive`, { method: 'POST', body: { archived } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await statuses.refresh()
  }
}

/** Permanent deletion: administrators only, archived statuses no stay has ever had. */
async function remove(s: StayStatus) {
  problem.value = ''
  const usage = await usageOf(s)
  if (usage.records) {
    problem.value = t('fields.statuses.remove.kept', { label: s.label, stays: stays(usage.records) })
    return
  }
  if (!(await confirm({
    title: t('fields.statuses.remove.title'),
    text: t('fields.statuses.remove.text', { label: s.label }),
    confirmLabel: t('common.deleteForever'),
    danger: true,
  }))) return
  try {
    const result = await $fetch<{ message: string }>(`/api/statuses/${s.id}`, { method: 'DELETE' })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await statuses.refresh()
  }
}

/** Same as fields: "Вище" and "Нижче" in the row's menu move it one place among the active statuses. */
async function move(s: StayStatus, by: -1 | 1) {
  const ids = rows.value.filter((x) => !x.archived).map((x) => x.id as string)
  const i = ids.indexOf(s.id)
  const j = i + by
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>('/api/statuses/order', { method: 'POST', body: { ids } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await statuses.refresh()
  }
}

const actions = (s: StayStatus): MenuItem[] => s.archived
  ? [
      { label: t('common.restore'), select: () => setArchived(s, false) },
      ...(auth.can('config.delete') ? [{ label: t('common.deleteForever'), danger: true, select: () => remove(s) }] : []),
    ]
  : [
      { label: t('common.change'), select: () => edit(s) },
      { label: t('common.up'), select: () => move(s, -1) },
      { label: t('common.down'), select: () => move(s, 1) },
      { label: t('common.archive'), danger: true, select: () => setArchived(s, true) },
    ]

const marks = (s: StayStatus) => [
  s.initial && t('fields.statuses.initial'),
  s.endsStay && t('fields.statuses.endsStay'),
  s.archived && t('fields.statuses.archived'),
].filter(Boolean).join(', ') || '—'
const columns = computed(() => defineColumns<StayStatus>([
  { key: 'label', label: t('common.status'), width: '260px' },
  { key: 'look', label: t('fields.statuses.columns.look'), width: '220px', value: (s) => (s.endsStay ? t('fields.statuses.freed') : t(BED_LOOK_LABEL[s.look])) },
  { key: 'next', label: t('fields.statuses.columns.next'), value: (s) => (s.next.length ? s.next.map(labelOf).join(', ') : '—'), class: 'truncate' },
  { key: 'kind', label: t('fields.statuses.columns.marks'), width: '200px', value: marks },
  { key: 'menu', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))
</script>

<template>
  <AppPage :title="t('fields.statuses.title')">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="edit(null)">{{ t('fields.statuses.add') }}</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('fields.statuses.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable :caption="t('fields.statuses.title')" :columns="columns" :rows="rows" :row-key="(s) => s.id" :row-class="(s) => (s.archived ? 'text-muted' : undefined)" min-width="860px">
        <template #cell-label="{ row }">
          <UiBadge :tone="row.tone">{{ row.label }}</UiBadge>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu :label="t('fields.statuses.rowActions', { label: row.label })" :items="actions(row)" />
        </template>
      </UiDataTable>
    </div>
    <SettingsStatusEditor v-model:open="editorOpen" :status="editing" :all="statuses.all.value" @saved="statuses.refresh()" />
  </AppPage>
</template>
