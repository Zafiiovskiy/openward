<script setup lang="ts">
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_ONLY, ROLE_PERMISSIONS, ROLE_SUMMARY, ROLES, type Permission } from '#shared/permissions'

definePageMeta({ layout: 'settings', can: 'accounts.manage' })
useHead({ title: 'Ролі та доступ' })

/**
 * Settings › Ролі та доступ: what each role may do, read-only. A person gets one role and,
 * if needed, extra permissions on their account (Облікові записи).
 */
interface Row { p: Permission }
const rows: Row[] = PERMISSIONS.map((p) => ({ p }))
const notes = (p: Permission) => [
  ROLE_ONLY.includes(p) && 'лише з роллю',
  PATIENT_DATA.includes(p) && 'дані пацієнтів',
  NOT_FOR_KEYS.includes(p) && 'не для ключів',
].filter(Boolean).join(', ')
const columns = defineColumns<Row>([
  { key: 'perm', label: 'Доступ', value: (r) => PERMISSION_LABEL[r.p], class: 'whitespace-nowrap' },
  ...ROLES.map((role) => ({ key: role, label: ROLE_LABEL[role], width: '140px', align: 'right' as const })),
  { key: 'notes', label: 'Позначки', width: '230px', value: (r) => notes(r.p), class: 'text-muted whitespace-nowrap' },
])
</script>

<template>
  <AppPage title="Ролі та доступ">
    <div class="flex flex-col gap-5">
      <p class="max-w-[72ch] text-muted">Кожна людина має одну роль. Додаткові доступи можна дати окремій людині в «Облікові записи». Доступи з позначкою «дані пацієнтів» ключ API отримує лише тоді, коли йому це дозволено.</p>
      <UiCardGrid min="240px">
        <div v-for="role in ROLES" :key="role" class="flex h-full flex-col rounded-xl border border-line px-4 py-3">
          <span class="truncate font-semibold">{{ ROLE_LABEL[role] }}</span>
          <span class="line-clamp-2 min-h-10 text-[13px] leading-5 text-muted" :title="ROLE_SUMMARY[role]">{{ ROLE_SUMMARY[role] }}</span>
        </div>
      </UiCardGrid>
      <UiDataTable caption="Доступи за ролями" :columns="columns" :rows="rows" :row-key="(r) => r.p" min-width="920px">
        <template v-for="role in ROLES" :key="role" #[`cell-${role}`]="{ row }">
          <span :class="ROLE_PERMISSIONS[role].includes(row.p) ? 'font-semibold text-bp' : 'text-muted'">{{ ROLE_PERMISSIONS[role].includes(row.p) ? 'так' : '—' }}</span>
        </template>
      </UiDataTable>
    </div>
  </AppPage>
</template>
