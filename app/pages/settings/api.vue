<script setup lang="ts">
import { PERMISSION_LABEL } from '#shared/permissions'
import type { ApiKeyRow } from '#shared/types/auth'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'Ключі доступу' })

/**
 * Settings › Ключі доступу: keys for scripts and AI agents. The same API the app uses
 * (docs/API.md) and an MCP endpoint, so another system's agent (DHIS2, Claude Code) can read
 * and set up OpenWard as far as its key allows.
 */
const toast = useToast()
const { confirm } = useConfirm()
const { data: keys, refresh } = await useFetch<ApiKeyRow[]>('/api/keys', { default: () => [] })
const editorOpen = ref(false)
const shown = ref<{ token: string; name: string } | null>(null)
const origin = computed(() => (import.meta.client ? window.location.origin : ''))
const mcpUrl = computed(() => `${origin.value}/mcp`)
const claudeCommand = computed(() => `claude mcp add --transport http openward ${mcpUrl.value} --header "Authorization: Bearer ${shown.value?.token ?? 'ow_…'}"`)
const jsonConfig = computed(() => JSON.stringify({ mcpServers: { openward: { type: 'http', url: mcpUrl.value, headers: { Authorization: `Bearer ${shown.value?.token ?? 'ow_…'}` } } } }, null, 2))

async function revoke(k: ApiKeyRow) {
  if (!(await confirm({ title: 'Відкликати ключ?', text: `«${k.name}» перестане працювати одразу. Скрипти й агенти з цим ключем втратять доступ. Повернути його не можна, можна створити новий.`, confirmLabel: 'Відкликати', danger: true }))) return
  const result = await $fetch<{ message: string }>(`/api/keys/${k.id}/revoke`, { method: 'POST' })
  toast.success(result.message)
  await refresh()
}
const actions = (k: ApiKeyRow): MenuItem[] => (k.revoked ? [] : [{ label: 'Відкликати', danger: true, select: () => revoke(k) }])
const state = (k: ApiKeyRow) => (k.revoked ? 'відкликано' : k.expiresAt && k.expiresAt < new Date().toISOString() ? 'прострочено' : 'діє')

const columns = defineColumns<ApiKeyRow>([
  { key: 'name', label: 'Ключ' },
  { key: 'owner', label: 'Від імені', width: '180px', value: (k) => displayName(k.owner), class: 'whitespace-nowrap' },
  { key: 'perms', label: 'Доступи', width: '300px' },
  { key: 'patient', label: 'Дані пацієнтів', width: '140px' },
  { key: 'used', label: 'Востаннє', width: '160px', value: (k) => formatWhen(k.lastUsedAt), class: 'whitespace-nowrap' },
  { key: 'state', label: 'Стан', width: '160px' },
  { key: 'menu', label: 'Дії', width: '64px', srOnly: true, align: 'right' },
])
</script>

<template>
  <AppPage title="Ключі доступу">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="editorOpen = true">Створити ключ</UiButton>
    </template>
    <div class="flex flex-col gap-5">
      <p class="max-w-[72ch] text-muted">Для скриптів і ШІ-агентів у мережі лікарні: усе, що можна зробити в застосунку, доступне через API, а налаштування і дані — ще й через MCP. Ключ діє від імені того, хто його створив, і лише в межах обраних доступів.</p>
      <div class="grid gap-4 lg:grid-cols-2">
        <UiCopyField label="Адреса MCP" :value="mcpUrl" />
        <UiCopyField label="Адреса API (перелік: docs/API.md)" :value="`${origin}/api`" />
      </div>
      <UiDataTable caption="Ключі доступу" :columns="columns" :rows="keys" :row-key="(k) => k.id" :row-class="(k) => (k.revoked ? 'text-muted' : undefined)" min-width="1040px" empty-text="Ключів ще немає. Створіть перший, щоб підключити агента чи скрипт.">
        <template #cell-name="{ row }">
          <span class="flex min-w-0 flex-col"><span class="truncate font-semibold" :title="row.name">{{ row.name }}</span><span class="text-[13px] text-muted">{{ row.prefix }}…</span></span>
        </template>
        <template #cell-perms="{ row }">
          <span class="line-clamp-2 text-[15px]" :title="row.permissions.map((p) => PERMISSION_LABEL[p]).join(', ')">{{ row.permissions.map((p) => PERMISSION_LABEL[p]).join(', ') }}</span>
        </template>
        <template #cell-patient="{ row }"><UiBadge :tone="row.patientData ? 'marigold' : 'neutral'">{{ row.patientData ? 'так' : 'ні' }}</UiBadge></template>
        <template #cell-state="{ row }">
          <span class="flex flex-col"><span>{{ state(row) }}</span><span v-if="!row.revoked" class="text-[13px] text-muted">{{ row.expiresAt ? `до ${formatDate(row.expiresAt)}` : 'без терміну' }}</span></span>
        </template>
        <template #cell-menu="{ row }"><UiMenu v-if="actions(row).length" :label="`Дії з ключем ${row.name}`" :items="actions(row)" /></template>
      </UiDataTable>
    </div>

    <SettingsKeyEditor v-model:open="editorOpen" @created="(token, name) => { shown = { token, name }; refresh() }" />
    <UiDialog :open="shown !== null" :title="`Ключ «${shown?.name ?? ''}»`" description="Скопіюйте зараз: більше його не буде видно." size="lg" @update:open="(o) => { if (!o) shown = null }">
      <div class="flex flex-col gap-4">
        <UiCopyField label="Ключ" :value="shown?.token ?? ''" />
        <UiCopyField label="Claude Code: додати сервер MCP" :value="claudeCommand" />
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">Інші клієнти MCP (JSON)</span>
          <pre class="overflow-x-auto rounded-lg bg-sheet p-3 text-[13px] leading-5">{{ jsonConfig }}</pre>
        </div>
      </div>
      <template #footer><UiButton variant="primary" size="sm" class="h-11" @click="shown = null">Готово</UiButton></template>
    </UiDialog>
  </AppPage>
</template>
