<script setup lang="ts">
import { registerStationInput } from '#shared/schemas/stations'
import type { StationRow, ThisStation } from '#shared/types/stations'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('station.settings.title') })

/**
 * Settings › Пости: the ward's computers that open straight to "Хто працює?". A computer is made
 * a station here, in its own browser (the key stays in that browser); any station can be revoked.
 */
const toast = useToast()
const { confirm } = useConfirm()
const { problem, run } = useAction()
const { data: stations, refresh } = await useFetch<StationRow[]>('/api/stations', { default: () => [] })
const { data: here, refresh: refreshHere } = await useFetch<{ station: ThisStation | null }>('/api/station', { default: () => ({ station: null }) })
const registerOpen = ref(false)

const form = useForm(registerStationInput, { name: '' }, async (data) => {
  const result = await $fetch<{ message: string }>('/api/stations', { method: 'POST', body: data })
  toast.success(result.message)
  registerOpen.value = false
  await Promise.all([refresh(), refreshHere()])
})
watch(registerOpen, (open) => { if (open) form.reset({ name: '' }) })

async function revoke(s: StationRow) {
  if (!(await confirm({ title: t('station.settings.revokeTitle'), text: t('station.settings.revokeText', { name: s.name }), confirmLabel: t('station.settings.revoke'), danger: true }))) return
  await run(() => $fetch<{ message: string }>(`/api/stations/${s.id}/revoke`, { method: 'POST' }), () => Promise.all([refresh(), refreshHere()]))
}
const actions = (s: StationRow): MenuItem[] => (s.revoked ? [] : [{ label: t('station.settings.revoke'), danger: true, select: () => revoke(s) }])

const columns = computed(() => defineColumns<StationRow>([
  { key: 'name', label: t('station.settings.columns.name'), sort: (s) => s.name },
  { key: 'createdBy', label: t('station.settings.columns.createdBy'), width: '200px', value: (s) => displayName(s.createdBy), class: 'whitespace-nowrap' },
  { key: 'lastSeen', label: t('station.settings.columns.lastSeen'), width: '180px', value: (s) => (s.lastSeenAt ? formatWhen(s.lastSeenAt) : t('station.settings.never')), sort: (s) => s.lastSeenAt, class: 'whitespace-nowrap' },
  { key: 'state', label: t('station.settings.columns.state'), width: '140px', value: (s) => t(s.revoked ? 'station.settings.revokedState' : 'station.settings.active') },
  { key: 'menu', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))
</script>

<template>
  <AppPage :title="t('station.settings.title')">
    <div class="flex flex-col gap-6">
      <p class="max-w-[72ch] text-muted">{{ t('station.settings.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>

      <section class="flex max-w-3xl flex-col gap-3 rounded-2xl border border-line bg-paper p-5" :aria-label="t('station.settings.thisComputer')">
        <h2 class="text-lg font-semibold">{{ t('station.settings.thisComputer') }}</h2>
        <p v-if="here.station" class="min-w-0">{{ t('station.settings.thisIsStation', { name: here.station.name }) }}</p>
        <template v-else>
          <p class="text-muted">{{ t('station.settings.notYet') }}</p>
          <div><UiButton variant="primary" class="h-12" @click="registerOpen = true">{{ t('station.settings.register') }}</UiButton></div>
        </template>
      </section>

      <UiEmptyState v-if="!stations.length" :title="t('station.settings.emptyTitle')" :text="t('station.settings.emptyText')" />
      <UiDataTable
        v-else
        :caption="t('station.settings.title')"
        :columns="columns"
        :rows="stations"
        :row-key="(s) => s.id"
        :row-class="(s) => (s.revoked ? 'text-muted' : undefined)"
        min-width="760px"
      >
        <template #cell-name="{ row }">
          <span class="flex min-w-0 items-center gap-2">
            <span class="truncate font-semibold" :title="row.name">{{ row.name }}</span>
            <UiBadge v-if="row.current" tone="ballpoint">{{ t('station.settings.current') }}</UiBadge>
          </span>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu v-if="actions(row).length" :items="actions(row)" :label="t('station.settings.actionsFor', { name: row.name })" />
        </template>
      </UiDataTable>
    </div>

    <UiFormDialog
      v-model:open="registerOpen"
      :title="t('station.settings.register')"
      :description="t('station.settings.registerHelp')"
      size="sm"
      :submit-label="t('station.settings.registerSubmit')"
      :pending="form.pending.value"
      :error="form.formError.value"
      @submit="form.submit"
    >
      <UiField v-slot="f" :label="t('station.settings.name')" :help="t('station.settings.nameHelp')" :error="form.errors.value['name']">
        <UiInput :id="f.id" v-model="form.values.name" :placeholder="t('station.settings.namePlaceholder')" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
    </UiFormDialog>
  </AppPage>
</template>
