<script setup lang="ts">
import { AUDIT_KIND_LABEL, AUDIT_KINDS, type AuditKind } from '#shared/schemas/audit'
import type { AuditRow } from '#shared/types/audit'
import type { AccountRow } from '#shared/types/auth'
import { localDate } from '#shared/utils/dates'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('admin.audit.title') })

/**
 * Settings › Журнал дій: everything people (and agents, through keys) did, one day at a time,
 * newest first. Every record is already stamped with who and when, so this page and reports
 * answer "who did what on the shift" without a separate handover.
 */
const auth = useAuth()
const date = ref(localDate())
const kind = ref<'all' | AuditKind>('all')
const person = ref('')
const query = computed(() => ({ date: date.value, ...(kind.value !== 'all' ? { kind: kind.value } : {}), ...(person.value ? { userId: person.value } : {}) }))
const { data: rows, error } = await useFetch<AuditRow[]>('/api/audit', { query, default: () => [] })
const { data: people } = await useFetch<AccountRow[]>('/api/accounts', { default: () => [], immediate: auth.can('accounts.manage') })
const personOptions = computed(() => [{ value: '', label: t('admin.audit.allPeople') }, ...people.value.map((p) => ({ value: p.id, label: p.name }))])

const pad = (n: number) => String(n).padStart(2, '0')
const time = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` }

const columns = computed(() => defineColumns<AuditRow>([
  { key: 'time', label: t('admin.audit.columns.time'), width: '100px', value: (r) => time(r.at), sort: (r) => r.at, class: 'tabular-nums' },
  { key: 'who', label: t('admin.audit.columns.who'), sort: (r) => (r.who ? displayName(r.who) : null) },
  { key: 'what', label: t('admin.audit.columns.what'), sort: (r) => r.text },
  { key: 'target', label: t('admin.audit.columns.target'), sort: (r) => r.target },
]))
const kindOptions = computed(() => [{ value: 'all' as const, label: t('common.all') }, ...AUDIT_KINDS.map((k) => ({ value: k, label: t(AUDIT_KIND_LABEL[k]) }))])
</script>

<template>
  <AppPage :title="t('admin.audit.title')">
    <template #actions>
      <UiSegmented
        v-model="kind"
        :label="t('admin.audit.which')"
        :options="kindOptions"
      />
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('admin.audit.intro') }}</p>
      <div class="flex flex-wrap items-center gap-3">
        <UiDayStepper v-model="date" />
        <UiSelect v-if="auth.can('accounts.manage')" v-model="person" :options="personOptions" :aria-label="t('admin.audit.whose')" class="w-full sm:w-72" />
        <span class="ml-auto text-[15px] text-muted">{{ t('admin.audit.count', { count: rows.length }) }}</span>
      </div>
      <UiAlert v-if="error">{{ t('admin.audit.loadError') }}</UiAlert>
      <UiDataTable
        v-else
        :caption="t('admin.audit.title')"
        :columns="columns"
        :rows="rows"
        :row-key="(r) => String(r.id)"
        min-width="760px"
        :empty-text="t('admin.audit.empty')"
      >
        <template #cell-who="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-medium" :title="row.who ?? ''">{{ row.who ? displayName(row.who) : '—' }}</span>
            <span v-if="row.viaKey" class="truncate text-[13px] leading-[18px] text-muted" :title="t('admin.audit.viaKeyTitle', { name: row.viaKey })">{{ t('admin.audit.viaKey', { name: row.viaKey }) }}</span>
          </span>
        </template>
        <template #cell-what="{ row }">
          <span class="block truncate" :title="row.text">{{ row.text }}</span>
        </template>
        <template #cell-target="{ row }">
          <NuxtLink v-if="row.link && row.target" :to="row.link" class="block truncate font-medium text-bp" :title="row.target">{{ row.target }}</NuxtLink>
          <span v-else class="block truncate text-muted" :title="row.target ?? ''">{{ row.target ?? '—' }}</span>
        </template>
      </UiDataTable>
    </div>
  </AppPage>
</template>
