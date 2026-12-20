<script setup lang="ts">
import { PERMISSION_LABEL } from '#shared/permissions'
import { BEARER, type ApiKeyRow } from '#shared/types/auth'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('admin.keys.title') })

/**
 * Settings › Ключі доступу: keys for scripts and AI agents. The same API the app uses
 * (docs/API.md) and an MCP endpoint, so another system's agent (DHIS2, Claude Code) can read
 * and set up OpenWard as far as its key allows.
 */
const { confirm } = useConfirm()
const { problem, run } = useAction()
const { data: keys, refresh } = await useFetch<ApiKeyRow[]>('/api/keys', { default: () => [] })
const editorOpen = ref(false)
const shown = ref<{ token: string; name: string } | null>(null)
const origin = computed(() => (import.meta.client ? window.location.origin : ''))
const mcpUrl = computed(() => `${origin.value}/mcp`)
const claudeCommand = computed(() => `claude mcp add --transport http openward ${mcpUrl.value} --header "Authorization: ${BEARER}${shown.value?.token ?? 'ow_…'}"`)
const jsonConfig = computed(() => JSON.stringify({ mcpServers: { openward: { type: 'http', url: mcpUrl.value, headers: { Authorization: `${BEARER}${shown.value?.token ?? 'ow_…'}` } } } }, null, 2))

async function revoke(k: ApiKeyRow) {
  if (!(await confirm({ title: t('admin.keys.revokeTitle'), text: t('admin.keys.revokeText', { name: k.name }), confirmLabel: t('admin.keys.revoke'), danger: true }))) return
  await run(() => $fetch<{ message: string }>(`/api/keys/${k.id}/revoke`, { method: 'POST' }), refresh)
}
const actions = (k: ApiKeyRow): MenuItem[] => (k.revoked ? [] : [{ label: t('admin.keys.revoke'), danger: true, select: () => revoke(k) }])
const state = (k: ApiKeyRow) => t(k.revoked ? 'admin.keys.state.revoked' : k.expiresAt && k.expiresAt < new Date().toISOString() ? 'admin.keys.state.expired' : 'admin.keys.state.active')
const permissionsText = (k: ApiKeyRow) => k.permissions.map((p) => t(PERMISSION_LABEL[p])).join(', ')

const columns = computed(() => defineColumns<ApiKeyRow>([
  { key: 'name', label: t('admin.keys.columns.key'), sort: (k) => k.name },
  { key: 'owner', label: t('admin.keys.columns.owner'), width: '180px', value: (k) => displayName(k.owner), class: 'whitespace-nowrap' },
  { key: 'perms', label: t('admin.keys.columns.permissions'), width: '300px', sort: permissionsText },
  { key: 'patient', label: t('admin.keys.columns.patientData'), width: '140px', sort: (k) => k.patientData },
  { key: 'used', label: t('admin.keys.columns.used'), width: '160px', value: (k) => formatWhen(k.lastUsedAt), sort: (k) => k.lastUsedAt, class: 'whitespace-nowrap' },
  { key: 'state', label: t('admin.keys.columns.state'), width: '160px', sort: state },
  { key: 'menu', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))
</script>

<template>
  <AppPage :title="t('admin.keys.title')">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="editorOpen = true">{{ t('admin.keys.create') }}</UiButton>
    </template>
    <div class="flex flex-col gap-5">
      <p class="max-w-[72ch] text-muted">{{ t('admin.keys.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <div class="grid gap-4 lg:grid-cols-2">
        <UiCopyField :label="t('admin.keys.mcpUrl')" :value="mcpUrl" />
        <UiCopyField :label="t('admin.keys.apiUrl')" :value="`${origin}/api`" />
      </div>
      <UiDataTable :caption="t('admin.keys.title')" :columns="columns" :rows="keys" :row-key="(k) => k.id" :row-class="(k) => (k.revoked ? 'text-muted' : undefined)" min-width="1040px" :empty-text="t('admin.keys.empty')">
        <template #cell-name="{ row }">
          <span class="flex min-w-0 flex-col"><span class="truncate font-semibold" :title="row.name">{{ row.name }}</span><span class="text-[13px] text-muted">{{ row.prefix }}…</span></span>
        </template>
        <template #cell-perms="{ row }">
          <span class="line-clamp-2 text-[15px]" :title="permissionsText(row)">{{ permissionsText(row) }}</span>
        </template>
        <template #cell-patient="{ row }"><UiBadge :tone="row.patientData ? 'marigold' : 'neutral'">{{ t(row.patientData ? 'admin.yes' : 'admin.no') }}</UiBadge></template>
        <template #cell-state="{ row }">
          <span class="flex flex-col"><span>{{ state(row) }}</span><span v-if="!row.revoked" class="text-[13px] text-muted">{{ row.expiresAt ? t('admin.keys.until', { date: formatDate(row.expiresAt) }) : t('admin.keys.noExpiry') }}</span></span>
        </template>
        <template #cell-menu="{ row }"><UiMenu v-if="actions(row).length" :label="t('admin.keys.actionsFor', { name: row.name })" :items="actions(row)" /></template>
      </UiDataTable>
    </div>

    <SettingsKeyEditor v-model:open="editorOpen" @created="(token, name) => { shown = { token, name }; refresh() }" />
    <UiDialog :open="shown !== null" :title="t('admin.keys.shown.title', { name: shown?.name ?? '' })" :description="t('admin.keys.shown.description')" size="lg" @update:open="(o) => { if (!o) shown = null }">
      <div class="flex flex-col gap-4">
        <UiCopyField :label="t('admin.keys.shown.key')" :value="shown?.token ?? ''" />
        <UiCopyField :label="t('admin.keys.shown.claude')" :value="claudeCommand" />
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">{{ t('admin.keys.shown.json') }}</span>
          <pre class="overflow-x-auto rounded-lg bg-sheet p-3 text-[13px] leading-5">{{ jsonConfig }}</pre>
        </div>
      </div>
      <template #footer><UiButton variant="primary" size="sm" class="h-11" @click="shown = null">{{ t('common.done') }}</UiButton></template>
    </UiDialog>
  </AppPage>
</template>
