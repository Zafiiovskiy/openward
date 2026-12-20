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

/** The active statuses in the order people drag them to (menus show them so); saved once a drag settles. */
const order = ref<StayStatus[]>([])
watch(() => rows.value.filter((x) => !x.archived), (list) => { order.value = list }, { immediate: true })
const archived = computed(() => rows.value.filter((x) => x.archived))
async function saveOrder(list: StayStatus[]) {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>('/api/statuses/order', { method: 'POST', body: { ids: list.map((x) => x.id) } })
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
      { label: t('common.archive'), danger: true, select: () => setArchived(s, true) },
    ]

/** What the status does: starts stays, ends them, or how the bed looks while it lasts. */
const meaning = (s: StayStatus) => [
  s.initial && t('fields.statuses.initial'),
  s.endsStay ? t('fields.statuses.freed') : t('fields.statuses.bedLooks', { look: t(BED_LOOK_LABEL[s.look]).toLowerCase() }),
].filter(Boolean).join(' · ')
/** What may follow it, in words; a status that ends the stay has nothing after it. */
const after = (s: StayStatus) => (s.endsStay ? t('fields.statuses.endsStay') : s.next.length ? t('fields.statuses.nextList', { list: s.next.map(labelOf).join(', ') }) : t('fields.statuses.nextNone'))
</script>

<template>
  <AppPage :title="t('fields.statuses.title')">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="edit(null)">{{ t('fields.statuses.add') }}</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('fields.statuses.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiSortableList v-model:items="order" :label="t('fields.statuses.orderLabel')" :item-key="(x) => x.id" :item-label="(x) => x.label" @reordered="saveOrder">
        <template #default="{ item: x }">
          <div class="flex min-w-0 flex-col gap-1 py-1.5 pl-1 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)] md:items-center md:gap-6">
            <button type="button" class="flex min-w-0 flex-col items-start gap-1 rounded-lg text-left" :aria-label="t('fields.statuses.editStatus', { label: x.label })" @click="edit(x)">
              <UiBadge :tone="x.tone" class="max-w-full truncate" :title="x.label">{{ x.label }}</UiBadge>
              <span class="truncate text-[13px] leading-[18px] text-muted">{{ x.key }}</span>
            </button>
            <span class="flex min-w-0 flex-col">
              <span class="truncate text-[15px]" :title="meaning(x)">{{ meaning(x) }}</span>
              <span class="truncate text-[13px] leading-[18px] text-muted" :title="after(x)">{{ after(x) }}</span>
            </span>
          </div>
        </template>
        <template #actions="{ item: x }">
          <UiMenu :label="t('fields.statuses.rowActions', { label: x.label })" :items="actions(x)" />
        </template>
      </UiSortableList>

      <section v-if="archived.length" aria-labelledby="statuses-archive" class="mt-4 flex flex-col gap-2">
        <h2 id="statuses-archive" class="text-[17px] leading-6 font-semibold">{{ t('fields.statuses.archiveTitle') }}</h2>
        <p class="text-[15px] text-muted">{{ t('fields.statuses.archiveText') }}</p>
        <ul class="flex flex-col divide-y divide-line rounded-xl border border-line">
          <li v-for="x in archived" :key="x.id" class="flex min-h-12 min-w-0 items-center gap-3 py-1 pr-1 pl-4">
            <span class="flex min-w-0 flex-1 items-center gap-3 text-muted">
              <UiBadge :tone="x.tone" class="max-w-full truncate opacity-70" :title="x.label">{{ x.label }}</UiBadge>
              <span class="truncate text-[13px] leading-[18px]">{{ x.key }}</span>
            </span>
            <UiMenu :label="t('fields.statuses.rowActions', { label: x.label })" :items="actions(x)" />
          </li>
        </ul>
      </section>
    </div>
    <SettingsStatusEditor v-model:open="editorOpen" :status="editing" :all="statuses.all.value" @saved="statuses.refresh()" />
  </AppPage>
</template>
