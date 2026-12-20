<script setup lang="ts">
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_ONLY, ROLE_PERMISSIONS, ROLE_SUMMARY, ROLES, type Permission } from '#shared/permissions'

definePageMeta({ can: 'accounts.manage' })
useHead({ title: () => t('admin.rolesPage.title') })

/**
 * Settings › Ролі та доступ: what each role may do, read-only. A person gets one role and,
 * if needed, extra permissions on their account (Облікові записи).
 */
interface Row { p: Permission }
const rows: Row[] = PERMISSIONS.map((p) => ({ p }))
const notes = (p: Permission) => [
  ROLE_ONLY.includes(p) && t('admin.rolesPage.notes.roleOnly'),
  PATIENT_DATA.includes(p) && t('admin.rolesPage.notes.patientData'),
  NOT_FOR_KEYS.includes(p) && t('admin.rolesPage.notes.notForKeys'),
].filter(Boolean).join(', ')
const columns = computed(() => defineColumns<Row>([
  { key: 'perm', label: t('admin.rolesPage.columns.permission'), value: (r) => t(PERMISSION_LABEL[r.p]), class: 'whitespace-nowrap' },
  ...ROLES.map((role) => ({ key: role, label: t(ROLE_LABEL[role]), width: '140px', align: 'right' as const })),
  { key: 'notes', label: t('admin.rolesPage.columns.notes'), width: '230px', value: (r) => notes(r.p), class: 'text-muted whitespace-nowrap' },
]))
</script>

<template>
  <AppPage :title="t('admin.rolesPage.title')">
    <div class="flex flex-col gap-5">
      <p class="max-w-[72ch] text-muted">{{ t('admin.rolesPage.intro') }}</p>
      <UiCardGrid min="240px">
        <div v-for="role in ROLES" :key="role" class="flex h-full flex-col rounded-xl border border-line px-4 py-3">
          <span class="truncate font-semibold">{{ t(ROLE_LABEL[role]) }}</span>
          <span class="line-clamp-2 min-h-10 text-[13px] leading-5 text-muted" :title="t(ROLE_SUMMARY[role])">{{ t(ROLE_SUMMARY[role]) }}</span>
        </div>
      </UiCardGrid>
      <UiDataTable :caption="t('admin.rolesPage.caption')" :columns="columns" :rows="rows" :row-key="(r) => r.p" min-width="920px">
        <template v-for="role in ROLES" :key="role" #[`cell-${role}`]="{ row }">
          <span :class="ROLE_PERMISSIONS[role].includes(row.p) ? 'font-semibold text-bp' : 'text-muted'">{{ ROLE_PERMISSIONS[role].includes(row.p) ? t('admin.yes') : '—' }}</span>
        </template>
      </UiDataTable>
    </div>
  </AppPage>
</template>
