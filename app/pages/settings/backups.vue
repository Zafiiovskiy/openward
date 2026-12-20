<script setup lang="ts">
import type { BackupStatus, RestoreCheck } from '#shared/types/backups'
import { intlLocale, type MessageKey } from '#shared/i18n'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('admin.backups.title') })

/**
 * Settings › Резервні копії: is the database being copied, when it last caught up, and a
 * restore check that proves the copy can be brought back. Set up in docs/INSTALL.md.
 */
const toast = useToast()
const { data: status, refresh, error } = await useFetch<BackupStatus>('/api/backups')
const check = ref<RestoreCheck | null>(null)
const checking = ref(false)
const problem = ref('')

type State = 'ok' | 'behind' | 'off' | 'broken'
const state = computed<State>(() => {
  const s = status.value
  if (!s?.configured || !s.litestream) return 'off'
  if (s.problem || !s.lastCopyAt) return 'broken'
  return (s.lagSeconds ?? 0) > 600 ? 'behind' : 'ok'
})
const STATE: Record<State, { label: MessageKey; tone: 'ballpoint' | 'marigold' | 'danger' | 'neutral' }> = {
  ok: { label: 'admin.backups.state.ok', tone: 'ballpoint' },
  behind: { label: 'admin.backups.state.behind', tone: 'marigold' },
  off: { label: 'admin.backups.state.off', tone: 'danger' },
  broken: { label: 'admin.backups.state.broken', tone: 'danger' },
}
const mb = (b: number) => t('admin.backups.megabytes', { size: new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(b / 1024 / 1024) })
const lag = (s: number | null) => (s === null ? '—' : s < 60 ? t('admin.backups.lagSeconds') : s < 3600 ? t('common.minutesShort', { count: Math.round(s / 60) }) : t('admin.backups.lagHours', { count: Math.round(s / 3600) }))
const countItems = (c: BackupStatus['counts']) => [
  { label: t('admin.backups.counts.patients'), value: String(c.patients) }, { label: t('admin.backups.counts.stays'), value: String(c.stays) },
  { label: t('admin.backups.counts.administrations'), value: String(c.administrations) }, { label: t('admin.backups.counts.movements'), value: String(c.movements) },
]
const ENV_EXAMPLES: Record<string, string> = { variable: 'LITESTREAM_REPLICA_URL', file: 'file:///backup/openward', sftp: 'sftp://openward@nas/volume1/openward' }

async function runCheck() {
  checking.value = true
  problem.value = ''
  check.value = null
  try {
    check.value = await $fetch<RestoreCheck>('/api/backups/check', { method: 'POST' })
    if (check.value.ok) toast.success(t('admin.backups.checked'))
    else problem.value = check.value.message
  } catch (e) {
    problem.value = firstError(e)
  } finally {
    checking.value = false
    await refresh()
  }
}
</script>

<template>
  <AppPage :title="t('admin.backups.title')">
    <template #actions>
      <UiButton class="h-12" @click="refresh()">{{ t('common.refresh') }}</UiButton>
      <UiButton variant="primary" class="h-12" :disabled="checking || state === 'off'" @click="runCheck">{{ t(checking ? 'admin.backups.checking' : 'admin.backups.check') }}</UiButton>
    </template>
    <div class="flex max-w-4xl flex-col gap-5">
      <p class="max-w-[72ch] text-muted">{{ t('admin.backups.intro') }}</p>
      <UiAlert v-if="error">{{ t('admin.backups.loadError') }}</UiAlert>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiAlert v-if="status?.problem">{{ status.problem }}</UiAlert>

      <section v-if="status" class="flex flex-col gap-4 rounded-2xl border border-line px-5 py-4 sm:px-6">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-xl font-semibold">{{ t('admin.backups.copying') }}</h2>
          <UiBadge :tone="STATE[state].tone">{{ t(STATE[state].label) }}</UiBadge>
        </div>
        <template v-if="state === 'off'">
          <p class="max-w-[70ch]">{{ t('admin.backups.off') }}</p>
          <ol class="ml-5 list-decimal space-y-1 text-[15px]">
            <li>{{ t('admin.backups.steps.share') }}</li>
            <li>
              <UiMessage :text="t('admin.backups.steps.env')">
                <template v-for="(example, name) in ENV_EXAMPLES" :key="name" #[name]><code class="rounded bg-sheet px-1">{{ example }}</code></template>
              </UiMessage>
            </li>
            <li>{{ t('admin.backups.steps.back') }}</li>
          </ol>
          <p class="text-[15px] text-muted">{{ t('admin.backups.docs') }}</p>
        </template>
        <UiDetails
          v-else :items="[
            { label: t('admin.backups.where'), value: status.target },
            { label: t('admin.backups.lastCopy'), value: status.lastCopyAt ? formatWhen(status.lastCopyAt) : t('admin.backups.noCopyYet'), note: status.lagSeconds !== null ? t('admin.backups.lag', { lag: lag(status.lagSeconds) }) : undefined },
            { label: t('admin.backups.size'), value: mb(status.database.sizeBytes), note: status.database.walBytes ? t('admin.backups.wal', { size: mb(status.database.walBytes) }) : undefined },
          ]"
        />
        <UiDetails :items="countItems(status.counts)" />
      </section>

      <section v-if="check" class="flex flex-col gap-3 rounded-2xl border px-5 py-4 sm:px-6" :class="check.ok ? 'border-line' : 'border-danger'">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-xl font-semibold">{{ t('admin.backups.restoreCheck') }}</h2>
          <UiBadge :tone="check.ok ? 'ballpoint' : 'danger'">{{ t(check.ok ? 'admin.backups.allGood' : 'admin.backups.problem') }}</UiBadge>
        </div>
        <p>{{ check.message }}</p>
        <UiDetails
          :items="[
            { label: t('admin.backups.copyState'), value: check.restoredTo ? formatWhen(check.restoredTo) : '—' },
            { label: t('admin.backups.integrity'), value: check.integrity === 'ok' ? t('admin.backups.intact') : check.integrity },
            ...countItems(check.counts),
          ]"
        />
        <p class="text-[13px] text-muted">{{ t('admin.backups.restoredNote') }} {{ t('admin.backups.patientsInCopy', { count: check.counts.patients }) }}</p>
      </section>
    </div>
  </AppPage>
</template>
