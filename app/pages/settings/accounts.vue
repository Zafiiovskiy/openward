<script setup lang="ts">
import { createAccountInput } from '#shared/schemas/auth'
import { PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_ONLY, ROLE_PERMISSIONS, ROLE_SUMMARY, ROLES, type Permission, type Role } from '#shared/permissions'
import type { AccountRow } from '#shared/types/auth'

definePageMeta({ can: 'accounts.manage' })
useHead({ title: () => t('admin.accounts.title') })

const auth = useAuth()
const toast = useToast()
const { confirm } = useConfirm()
const { data: accounts, refresh: refreshAccounts } = await useFetch('/api/accounts', { default: () => [] })
const { data: invites, refresh: refreshInvites } = await useFetch('/api/invites', { default: () => [] })

type Tab = 'active' | 'invites' | 'off'
const tab = ref<Tab>('active')
const search = ref('')
const active = computed(() => accounts.value.filter((a) => a.active))
const disabled = computed(() => accounts.value.filter((a) => !a.active))
const rows = computed(() => {
  const q = search.value.trim().toLowerCase()
  return (tab.value === 'off' ? disabled.value : active.value).filter((a) => !q || a.name.toLowerCase().includes(q) || a.login.includes(q))
})
const tabs = computed(() => [
  { value: 'active' as const, label: t('admin.accounts.tabs.active'), count: active.value.length },
  { value: 'invites' as const, label: t('admin.accounts.tabs.invites'), count: invites.value.length },
  { value: 'off' as const, label: t('admin.accounts.tabs.off'), count: disabled.value.length },
])

const roleOptions = computed(() => ROLES.map((role) => ({ value: role, label: t(ROLE_LABEL[role]) })))
const signIn = (a: AccountRow) => t(!a.hasPassword ? 'admin.accounts.signIn.noPassword' : a.mustChangePassword ? 'admin.accounts.signIn.firstLogin' : a.hasPin ? 'admin.accounts.signIn.passwordAndPin' : 'admin.accounts.signIn.password')
const extras = (a: AccountRow) => a.extraPermissions.map((p) => t(PERMISSION_LABEL[p])).join(', ') || '—'

const columns = computed(() => defineColumns<AccountRow>([
  { key: 'person', label: t('admin.accounts.columns.person'), sort: (a) => a.name },
  { key: 'role', label: t('admin.accounts.columns.role'), width: '230px', sort: (a) => roleOptions.value.find((o) => o.value === a.role)?.label },
  { key: 'extra', label: t('admin.accounts.columns.extra'), value: extras, class: 'text-sm text-muted' },
  { key: 'signin', label: t('admin.accounts.columns.signIn'), width: '170px', sort: signIn },
  { key: 'last', label: t('admin.accounts.columns.last'), width: '150px', value: (a) => formatWhen(a.lastSeenAt), sort: (a) => a.lastSeenAt, class: 'text-sm text-muted' },
  { key: 'actions', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))

/** One place that sends account changes: success as a toast, a refusal as the page alert. */
const problem = ref('')
async function update(account: AccountRow, body: { role?: Role; extraPermissions?: Permission[]; active?: boolean }, done: string) {
  problem.value = ''
  try {
    await $fetch(`/api/accounts/${account.id}`, { method: 'PATCH', body })
    toast.success(done)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await refreshAccounts()
  }
}

async function disable(a: AccountRow) {
  const ok = await confirm({
    title: t('admin.accounts.disable.title'),
    text: t('admin.accounts.disable.text', { name: a.name }),
    confirmLabel: t('admin.accounts.disable.label'),
    danger: true,
  })
  if (ok) await update(a, { active: false }, t('admin.accounts.disable.done', { name: a.name }))
}

const shown = ref<{ title: string; text: string; value: string; label: string } | null>(null)
async function reset(account: AccountRow) {
  // Someone added through the API or MCP has no password yet: giving one ends nothing, no need to ask.
  const ok = !account.hasPassword || await confirm({
    title: t('admin.accounts.password.resetTitle'),
    text: t('admin.accounts.password.resetText', { name: account.name }),
    confirmLabel: t('admin.accounts.password.reset'),
  })
  if (!ok) return
  const result = await $fetch(`/api/accounts/${account.id}/reset-password`, { method: 'POST' })
  shown.value = {
    title: t(account.hasPassword ? 'admin.accounts.password.wasReset' : 'admin.accounts.password.given'),
    text: t('admin.accounts.password.handOver', { name: account.name }),
    value: result.temporaryPassword,
    label: t('admin.accounts.password.temporary'),
  }
  await refreshAccounts()
}

const menu = (a: AccountRow) => [
  { label: t('admin.accounts.extras.label'), select: () => openExtras(a) },
  { label: t(a.hasPassword ? 'admin.accounts.password.reset' : 'admin.accounts.password.give'), select: () => reset(a) },
  a.active
    ? { label: t('admin.accounts.disable.label'), danger: true, select: () => disable(a) }
    : { label: t('admin.accounts.enable.label'), select: () => update(a, { active: true }, t('admin.accounts.enable.done', { name: a.name })) },
]

/** Extra permissions on top of a role. */
const extrasFor = ref<AccountRow | null>(null)
const extrasChosen = ref<Permission[]>([])
const extrasOpen = computed({ get: () => extrasFor.value !== null, set: (open) => { if (!open) extrasFor.value = null } })
const extraOptions = computed(() => (extrasFor.value ? PERMISSIONS.filter((p) => !ROLE_PERMISSIONS[extrasFor.value!.role].includes(p) && !ROLE_ONLY.includes(p)) : []))
function openExtras(a: AccountRow) {
  extrasFor.value = a
  extrasChosen.value = [...a.extraPermissions]
}
async function saveExtras() {
  if (!extrasFor.value) return
  const a = extrasFor.value
  extrasFor.value = null
  await update(a, { extraPermissions: extrasChosen.value }, t('admin.accounts.extras.saved', { name: displayName(a.name) }))
}

/** Invite: a link people open themselves, or an account made by hand for staff without email. */
type Mode = 'link' | 'manual'
const inviteOpen = ref(false)
const mode = ref<Mode>('link')
const inviteRole = ref<Role>('nurse')
const days = ref(7)
const uses = ref<'1' | '5' | 'none'>('5')
const createdLink = ref('')
const linkPending = ref(false)
const linkError = ref('')
const roleChoices = computed(() => ROLES.map((role) => ({ value: role, label: t(ROLE_LABEL[role]), description: t(ROLE_SUMMARY[role]) })))
const dayOptions = computed(() => [1, 3, 7, 14, 30].map((d) => ({ value: d, label: t('admin.accounts.dialog.days', { count: d }) })))

function openInvite() {
  inviteOpen.value = true
  createdLink.value = ''
  linkError.value = ''
  manualResult.value = ''
}
async function createLink() {
  linkPending.value = true
  linkError.value = ''
  try {
    const result = await $fetch('/api/invites', {
      method: 'POST',
      body: { role: inviteRole.value, expiresInDays: days.value, maxUses: uses.value === 'none' ? null : Number(uses.value) },
    })
    createdLink.value = result.url
    await refreshInvites()
  } catch (error) {
    linkError.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    linkPending.value = false
  }
}

const manualResult = ref('')
const manual = useForm(createAccountInput.omit({ role: true }), { name: '', login: '' }, async (data) => {
  const result = await $fetch('/api/accounts', { method: 'POST', body: { ...data, role: inviteRole.value } })
  manualResult.value = result.temporaryPassword
  await refreshAccounts()
})

async function revoke(id: string) {
  const ok = await confirm({
    title: t('admin.accounts.invites.revokeTitle'),
    text: t('admin.accounts.invites.revokeText'),
    confirmLabel: t('admin.accounts.invites.revokeConfirm'),
    cancelLabel: t('admin.accounts.invites.keep'),
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/invites/${id}`, { method: 'DELETE' })
  toast.success(t('admin.accounts.invites.revoked'))
  await refreshInvites()
}
const usesText = (used: number, max: number | null) => (max === null ? t('admin.accounts.invites.usesUnlimited', { used }) : t('admin.accounts.invites.usesOf', { used, max }))
const inviteName = (invite: { label: string | null; role: Role }) => invite.label || t('admin.accounts.invites.named', { role: t(ROLE_LABEL[invite.role]).toLowerCase() })
</script>

<template>
  <AppPage :title="t('admin.accounts.title')">
    <template #actions>
      <UiButton v-if="auth.can('accounts.manage')" variant="primary" size="sm" class="h-11" @click="openInvite">{{ t('admin.accounts.invite') }}</UiButton>
    </template>

    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center gap-3">
        <UiSegmented v-model="tab" :label="t('admin.accounts.show')" :options="tabs" />
        <UiSearchInput v-if="tab !== 'invites'" v-model="search" :label="t('admin.accounts.search')" :placeholder="t('admin.accounts.searchPlaceholder')" class="w-full sm:w-64" />
      </div>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>

      <UiDataTable v-if="tab !== 'invites'" :caption="t('admin.accounts.title')" :columns="columns" :rows="rows" :row-key="(a) => a.id" min-width="900px" :empty-text="t('admin.accounts.empty')">
        <template #cell-person="{ row }">
          <span class="flex items-center gap-3">
            <UiAvatar :name="row.name" :src="row.avatar" size="sm" />
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold">{{ row.name }} <span v-if="row.id === auth.user.value?.id" class="font-normal text-muted">{{ t('admin.accounts.you') }}</span></span>
              <span class="text-[13px] leading-[18px] text-muted">{{ row.login }}</span>
            </span>
          </span>
        </template>
        <template #cell-role="{ row }">
          <UiSelect
            :model-value="row.role"
            :options="roleOptions"
            size="sm"
            :aria-label="t('admin.accounts.roleOf', { name: row.name })"
            @update:model-value="(role) => update(row, { role }, t('admin.accounts.roleChanged', { name: row.name }))"
          />
        </template>
        <template #cell-signin="{ row }">
          <span class="text-sm" :class="row.mustChangePassword ? 'text-mari-ink' : 'text-muted'">{{ signIn(row) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <UiMenu :label="t('admin.accounts.actionsFor', { name: row.name })" :items="menu(row)" />
        </template>
      </UiDataTable>

      <section v-else :aria-label="t('admin.accounts.invites.section')" class="flex flex-col gap-2.5">
        <p class="text-sm text-muted">{{ t('admin.accounts.invites.lostLink') }}</p>
        <div v-for="invite in invites" :key="invite.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line px-4 py-3.5">
          <span class="flex min-w-0 flex-[1_1_260px] flex-col">
            <span class="font-semibold">{{ inviteName(invite) }}</span>
            <span class="text-sm text-muted">{{ t('admin.accounts.invites.details', { uses: usesText(invite.uses, invite.maxUses), date: formatDate(invite.expiresAt), who: invite.createdBy }) }}</span>
          </span>
          <UiBadge>{{ t(ROLE_LABEL[invite.role]) }}</UiBadge>
          <UiButton variant="quiet" size="sm" class="text-danger hover:bg-danger-soft" @click="revoke(invite.id)">{{ t('admin.accounts.invites.revoke') }}</UiButton>
        </div>
        <UiEmptyState v-if="!invites.length" :title="t('admin.accounts.invites.emptyTitle')" :text="t('admin.accounts.invites.emptyText')">
          <UiButton variant="primary" class="mt-2" @click="openInvite">{{ t('admin.accounts.invite') }}</UiButton>
        </UiEmptyState>
      </section>
    </div>

    <UiDialog v-model:open="inviteOpen" :title="t('admin.accounts.dialog.title')" size="lg">
      <template #header-actions>
        <UiSegmented v-model="mode" :label="t('admin.accounts.dialog.mode')" :options="[{ value: 'link', label: t('admin.accounts.dialog.link') }, { value: 'manual', label: t('admin.accounts.dialog.manual') }]" />
      </template>
      <div class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
          <span class="text-sm font-medium">{{ t('admin.accounts.dialog.role') }}</span>
          <UiChoiceCards v-model="inviteRole" :label="t('admin.accounts.dialog.role')" :options="roleChoices" min="300px" />
        </div>

        <template v-if="mode === 'link'">
          <div class="flex flex-wrap gap-5">
            <UiField v-slot="field" :label="t('admin.accounts.dialog.valid')" class="flex-[1_1_180px]">
              <UiSelect :id="field.id" v-model="days" :options="dayOptions" />
            </UiField>
            <div class="flex flex-[1_1_280px] flex-col gap-1.5">
              <span class="text-sm font-medium">{{ t('admin.accounts.dialog.uses') }}</span>
              <UiSegmented v-model="uses" :label="t('admin.accounts.dialog.uses')" :options="[{ value: '1', label: t('admin.accounts.dialog.once') }, { value: '5', label: t('admin.accounts.dialog.upToFive') }, { value: 'none', label: t('admin.accounts.dialog.unlimited') }]" />
            </div>
          </div>
          <UiAlert v-if="linkError">{{ linkError }}</UiAlert>
          <div v-if="createdLink" class="flex flex-col gap-1.5">
            <span class="text-sm font-medium">{{ t('admin.accounts.dialog.link') }}</span>
            <UiCopyField :value="createdLink" :label="t('admin.accounts.dialog.inviteLink')" />
            <p class="text-sm text-muted">{{ t('admin.accounts.dialog.linkHelp') }}</p>
          </div>
        </template>

        <template v-else>
          <UiAlert v-if="manual.formError.value">{{ manual.formError.value }}</UiAlert>
          <div v-if="!manualResult" class="grid grid-cols-2 gap-5">
            <UiField v-slot="field" :label="t('admin.accounts.dialog.name')" :error="manual.errors.value['name']" class="col-span-2">
              <UiInput :id="field.id" v-model="manual.values.name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
            </UiField>
            <UiField v-slot="field" :label="t('admin.accounts.dialog.login')" :error="manual.errors.value['login']" :help="t('admin.accounts.dialog.loginHelp')">
              <UiInput :id="field.id" v-model="manual.values.login" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
            </UiField>
          </div>
          <div v-else class="flex flex-col gap-1.5">
            <span class="text-sm font-medium">{{ t('admin.accounts.password.temporary') }}</span>
            <UiCopyField :value="manualResult" :label="t('admin.accounts.password.temporary')" />
            <p class="text-sm text-muted">{{ t('admin.accounts.dialog.passwordHelp') }}</p>
          </div>
        </template>
      </div>
      <template #footer>
        <UiButton size="sm" class="h-11" @click="inviteOpen = false">{{ t(createdLink || manualResult ? 'common.done' : 'common.cancel') }}</UiButton>
        <UiButton v-if="mode === 'link' && !createdLink" variant="primary" size="sm" class="h-11" :disabled="linkPending" @click="createLink">{{ t('admin.accounts.dialog.createLink') }}</UiButton>
        <UiButton v-if="mode === 'manual' && !manualResult" variant="primary" size="sm" class="h-11" :disabled="manual.pending.value" @click="manual.submit">{{ t('admin.accounts.dialog.createAccount') }}</UiButton>
      </template>
    </UiDialog>

    <UiFormDialog v-model:open="extrasOpen" :title="t('admin.accounts.extras.title', { name: extrasFor ? displayName(extrasFor.name) : '' })" :description="t('admin.accounts.extras.description')" size="sm" :submit-label="t('common.save')" @submit="saveExtras">
      <fieldset class="flex flex-col gap-1">
        <legend class="sr-only">{{ t('admin.accounts.extras.label') }}</legend>
        <label v-for="permission in extraOptions" :key="permission" class="flex min-h-11 items-center gap-3 text-base">
          <input v-model="extrasChosen" type="checkbox" :value="permission" class="size-5 accent-[var(--ballpoint)]">
          {{ t(PERMISSION_LABEL[permission]) }}
        </label>
        <p v-if="!extraOptions.length" class="text-muted">{{ t('admin.accounts.extras.allAlready') }}</p>
      </fieldset>
    </UiFormDialog>

    <UiDialog :open="shown !== null" :title="shown?.title ?? ''" size="sm" @update:open="(open) => { if (!open) shown = null }">
      <div v-if="shown" class="flex flex-col gap-3">
        <p>{{ shown.text }}</p>
        <UiCopyField :value="shown.value" :label="shown.label" />
      </div>
      <template #footer>
        <UiButton variant="primary" size="sm" class="h-11" @click="shown = null">{{ t('common.done') }}</UiButton>
      </template>
    </UiDialog>
  </AppPage>
</template>
