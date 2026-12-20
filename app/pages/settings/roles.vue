<script setup lang="ts">
import type { PermissionInfo } from '#shared/types/auth'

definePageMeta({ can: 'accounts.manage' })
useHead({ title: () => t('admin.rolesPage.title') })

/**
 * Settings › Ролі та доступ: what each role may do, read-only. A person gets one role and,
 * if needed, extra permissions on their account (Облікові записи).
 */
const { data: catalog } = await useFetch('/api/permissions', { default: () => ({ roles: [], permissions: [] }) })
const notes = (p: PermissionInfo) => [
  p.roleOnly && t('admin.rolesPage.notes.roleOnly'),
  p.patientData && t('admin.rolesPage.notes.patientData'),
  p.notForKeys && t('admin.rolesPage.notes.notForKeys'),
].filter(Boolean).join(', ')
const has = (role: string, p: PermissionInfo) => catalog.value.roles.find((r) => r.id === role)?.permissions.includes(p.id) ?? false
const columns = computed(() => defineColumns<PermissionInfo>([
  { key: 'perm', label: t('admin.rolesPage.columns.permission'), value: (r) => r.label, class: 'whitespace-nowrap' },
  ...catalog.value.roles.map((role) => ({ key: role.id, label: role.label, width: '140px', align: 'right' as const })),
  { key: 'notes', label: t('admin.rolesPage.columns.notes'), width: '230px', value: notes, class: 'text-muted whitespace-nowrap' },
]))
</script>

<template>
  <AppPage :title="t('admin.rolesPage.title')">
    <div class="flex flex-col gap-5">
      <p class="max-w-[72ch] text-muted">{{ t('admin.rolesPage.intro') }}</p>
      <UiCardGrid min="240px">
        <div v-for="role in catalog.roles" :key="role.id" class="flex h-full flex-col rounded-xl border border-line px-4 py-3">
          <span class="truncate font-semibold" :title="role.label">{{ role.label }}</span>
          <span class="line-clamp-2 min-h-10 text-[13px] leading-5 text-muted" :title="role.summary">{{ role.summary }}</span>
        </div>
      </UiCardGrid>
      <UiDataTable :caption="t('admin.rolesPage.caption')" :columns="columns" :rows="catalog.permissions" :row-key="(r) => r.id" min-width="920px">
        <template v-for="role in catalog.roles" :key="role.id" #[`cell-${role.id}`]="{ row }">
          <span :class="has(role.id, row) ? 'font-semibold text-bp' : 'text-muted'">{{ has(role.id, row) ? t('admin.yes') : '—' }}</span>
        </template>
      </UiDataTable>
    </div>
  </AppPage>
</template>
