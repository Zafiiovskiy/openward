<script setup lang="ts">
import { createAccountInput } from '#shared/schemas/auth'
import { PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_ONLY, ROLE_PERMISSIONS, ROLE_SUMMARY, ROLES, type Permission, type Role } from '#shared/permissions'
import type { AccountRow } from '#shared/types/auth'

definePageMeta({ layout: 'settings', can: 'accounts.manage' })
useHead({ title: 'Облікові записи' })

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
  { value: 'active' as const, label: 'Активні', count: active.value.length },
  { value: 'invites' as const, label: 'Запрошення', count: invites.value.length },
  { value: 'off' as const, label: 'Вимкнені', count: disabled.value.length },
])

const roleOptions = ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] }))
const signIn = (a: AccountRow) => (!a.hasPassword ? 'пароль не видано' : a.mustChangePassword ? 'чекає першого входу' : a.hasPin ? 'пароль і PIN' : 'пароль')
const extras = (a: AccountRow) => a.extraPermissions.map((p) => PERMISSION_LABEL[p]).join(', ') || '—'

const columns = defineColumns<AccountRow>([
  { key: 'person', label: 'Людина' },
  { key: 'role', label: 'Роль', width: '230px' },
  { key: 'extra', label: 'Додаткові доступи', value: extras, class: 'text-sm text-muted' },
  { key: 'signin', label: 'Вхід', width: '170px' },
  { key: 'last', label: 'Останній вхід', width: '150px', value: (a) => formatWhen(a.lastSeenAt), class: 'text-sm text-muted' },
  { key: 'actions', label: 'Дії', width: '64px', srOnly: true, align: 'right' },
])

/** One place that sends account changes: success as a toast, a refusal as the page alert. */
const problem = ref('')
async function update(account: AccountRow, body: { role?: Role; extraPermissions?: Permission[]; active?: boolean }, done: string) {
  problem.value = ''
  try {
    await $fetch(`/api/accounts/${account.id}`, { method: 'PATCH', body })
    toast.success(done)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await refreshAccounts()
  }
}

async function disable(a: AccountRow) {
  const ok = await confirm({
    title: 'Вимкнути обліковий запис?',
    text: `${a.name} більше не зможе увійти, а відкриті сеанси завершаться. Записи в журналі залишаться. Увімкнути знову можна будь-коли.`,
    confirmLabel: 'Вимкнути',
    danger: true,
  })
  if (ok) await update(a, { active: false }, `${a.name}: обліковий запис вимкнено.`)
}

const shown = ref<{ title: string; text: string; value: string; label: string } | null>(null)
async function reset(account: AccountRow) {
  // Someone added through the API or MCP has no password yet: giving one ends nothing, no need to ask.
  const ok = !account.hasPassword || await confirm({
    title: 'Скинути пароль?',
    text: `${account.name} отримає тимчасовий пароль і змінить його під час наступного входу. Відкриті сеанси завершаться.`,
    confirmLabel: 'Скинути пароль',
  })
  if (!ok) return
  const result = await $fetch(`/api/accounts/${account.id}/reset-password`, { method: 'POST' })
  shown.value = { title: account.hasPassword ? 'Пароль скинуто' : 'Пароль видано', text: `Передайте ${account.name} тимчасовий пароль. Під час входу пароль доведеться змінити.`, value: result.temporaryPassword, label: 'Тимчасовий пароль' }
  await refreshAccounts()
}

const menu = (a: AccountRow) => [
  { label: 'Додаткові доступи', select: () => openExtras(a) },
  { label: a.hasPassword ? 'Скинути пароль' : 'Видати пароль', select: () => reset(a) },
  a.active
    ? { label: 'Вимкнути', danger: true, select: () => disable(a) }
    : { label: 'Увімкнути', select: () => update(a, { active: true }, `${a.name}: обліковий запис увімкнено.`) },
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
  await update(a, { extraPermissions: extrasChosen.value }, `${displayName(a.name)}: доступи збережено.`)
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
const roleChoices = ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role], description: ROLE_SUMMARY[role] }))
const dayOptions = [1, 3, 7, 14, 30].map((d) => ({ value: d, label: d === 1 ? '1 день' : d < 5 ? `${d} дні` : `${d} днів` }))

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
    linkError.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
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
    title: 'Скасувати запрошення?',
    text: 'Посилання перестане працювати. Ті, хто вже створив обліковий запис, його збережуть.',
    confirmLabel: 'Скасувати запрошення',
    cancelLabel: 'Залишити',
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/invites/${id}`, { method: 'DELETE' })
  toast.success('Запрошення скасовано.')
  await refreshInvites()
}
const usesText = (used: number, max: number | null) => (max === null ? `використано ${used}, без обмежень` : `використано ${used} з ${max}`)
</script>

<template>
  <AppPage title="Облікові записи">
    <template #actions>
      <UiButton v-if="auth.can('accounts.manage')" variant="primary" size="sm" class="h-11" @click="openInvite">Запросити</UiButton>
    </template>

    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center gap-3">
        <UiSegmented v-model="tab" label="Показати" :options="tabs" />
        <UiSearchInput v-if="tab !== 'invites'" v-model="search" label="Пошук людини" placeholder="Ім’я або логін" class="w-full sm:w-64" />
      </div>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>

      <UiDataTable v-if="tab !== 'invites'" caption="Облікові записи" :columns="columns" :rows="rows" :row-key="(a) => a.id" min-width="900px" empty-text="Нікого немає">
        <template #cell-person="{ row }">
          <span class="flex items-center gap-3">
            <span aria-hidden="true" class="grid size-9 shrink-0 place-items-center rounded-full bg-bp-soft text-[13px] font-semibold text-bp">{{ initials(row.name) }}</span>
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold">{{ row.name }} <span v-if="row.id === auth.user.value?.id" class="font-normal text-muted">(ви)</span></span>
              <span class="text-[13px] leading-[18px] text-muted">{{ row.login }}</span>
            </span>
          </span>
        </template>
        <template #cell-role="{ row }">
          <UiSelect
            :model-value="row.role"
            :options="roleOptions"
            size="sm"
            :aria-label="`Роль: ${row.name}`"
            @update:model-value="(role) => update(row, { role }, `${row.name}: роль змінено.`)"
          />
        </template>
        <template #cell-signin="{ row }">
          <span class="text-sm" :class="row.mustChangePassword ? 'text-mari-ink' : 'text-muted'">{{ signIn(row) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <UiMenu :label="`Дії для ${row.name}`" :items="menu(row)" />
        </template>
      </UiDataTable>

      <section v-else aria-label="Активні запрошення" class="flex flex-col gap-2.5">
        <p class="text-sm text-muted">Посилання видно лише під час створення. Якщо його загубили, скасуйте запрошення й створіть нове.</p>
        <div v-for="invite in invites" :key="invite.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line px-4 py-3.5">
          <span class="flex min-w-0 flex-[1_1_260px] flex-col">
            <span class="font-semibold">{{ invite.label || `Запрошення: ${ROLE_LABEL[invite.role].toLowerCase()}` }}</span>
            <span class="text-sm text-muted">{{ usesText(invite.uses, invite.maxUses) }}, дійсне до {{ formatDate(invite.expiresAt) }}, створив(ла) {{ invite.createdBy }}</span>
          </span>
          <UiBadge>{{ ROLE_LABEL[invite.role] }}</UiBadge>
          <UiButton variant="quiet" size="sm" class="text-danger hover:bg-danger-soft" @click="revoke(invite.id)">Скасувати</UiButton>
        </div>
        <UiEmptyState v-if="!invites.length" title="Активних запрошень немає" text="Створіть посилання, щоб людина сама завела обліковий запис.">
          <UiButton variant="primary" class="mt-2" @click="openInvite">Запросити</UiButton>
        </UiEmptyState>
      </section>
    </div>

    <UiDialog v-model:open="inviteOpen" title="Запросити до OpenWard" size="lg">
      <template #header-actions>
        <UiSegmented v-model="mode" label="Спосіб" :options="[{ value: 'link', label: 'Посилання' }, { value: 'manual', label: 'Без пошти, вручну' }]" />
      </template>
      <div class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
          <span class="text-sm font-medium">Роль</span>
          <UiChoiceCards v-model="inviteRole" label="Роль" :options="roleChoices" min="300px" />
        </div>

        <template v-if="mode === 'link'">
          <div class="flex flex-wrap gap-5">
            <UiField v-slot="field" label="Дійсне" class="flex-[1_1_180px]">
              <UiSelect :id="field.id" v-model="days" :options="dayOptions" />
            </UiField>
            <div class="flex flex-[1_1_280px] flex-col gap-1.5">
              <span class="text-sm font-medium">Скільки разів можна використати</span>
              <UiSegmented v-model="uses" label="Скільки разів можна використати" :options="[{ value: '1', label: 'Один раз' }, { value: '5', label: 'До 5 разів' }, { value: 'none', label: 'Без обмежень' }]" />
            </div>
          </div>
          <UiAlert v-if="linkError">{{ linkError }}</UiAlert>
          <div v-if="createdLink" class="flex flex-col gap-1.5">
            <span class="text-sm font-medium">Посилання</span>
            <UiCopyField :value="createdLink" label="Посилання-запрошення" />
            <p class="text-sm text-muted">Надішліть посилання в месенджер. Людина сама задасть пароль і PIN. Посилання працює лише в мережі лікарні й більше не показуватиметься.</p>
          </div>
        </template>

        <template v-else>
          <UiAlert v-if="manual.formError.value">{{ manual.formError.value }}</UiAlert>
          <div v-if="!manualResult" class="grid grid-cols-2 gap-5">
            <UiField v-slot="field" label="Прізвище та ім’я" :error="manual.errors.value['name']" class="col-span-2">
              <UiInput :id="field.id" v-model="manual.values.name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
            </UiField>
            <UiField v-slot="field" label="Логін" :error="manual.errors.value['login']" help="Наприклад, boiko.h">
              <UiInput :id="field.id" v-model="manual.values.login" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
            </UiField>
          </div>
          <div v-else class="flex flex-col gap-1.5">
            <span class="text-sm font-medium">Тимчасовий пароль</span>
            <UiCopyField :value="manualResult" label="Тимчасовий пароль" />
            <p class="text-sm text-muted">Передайте пароль особисто. Під час першого входу людина змінить його і задасть PIN.</p>
          </div>
        </template>
      </div>
      <template #footer>
        <UiButton size="sm" class="h-11" @click="inviteOpen = false">{{ createdLink || manualResult ? 'Готово' : 'Скасувати' }}</UiButton>
        <UiButton v-if="mode === 'link' && !createdLink" variant="primary" size="sm" class="h-11" :disabled="linkPending" @click="createLink">Створити посилання</UiButton>
        <UiButton v-if="mode === 'manual' && !manualResult" variant="primary" size="sm" class="h-11" :disabled="manual.pending.value" @click="manual.submit">Створити обліковий запис</UiButton>
      </template>
    </UiDialog>

    <UiFormDialog v-model:open="extrasOpen" :title="`Додаткові доступи: ${extrasFor ? displayName(extrasFor.name) : ''}`" description="Понад те, що дає роль" size="sm" submit-label="Зберегти" @submit="saveExtras">
      <fieldset class="flex flex-col gap-1">
        <legend class="sr-only">Додаткові доступи</legend>
        <label v-for="permission in extraOptions" :key="permission" class="flex min-h-11 items-center gap-3 text-base">
          <input v-model="extrasChosen" type="checkbox" :value="permission" class="size-5 accent-[var(--ballpoint)]">
          {{ PERMISSION_LABEL[permission] }}
        </label>
        <p v-if="!extraOptions.length" class="text-muted">Ця роль уже має всі доступи.</p>
      </fieldset>
    </UiFormDialog>

    <UiDialog :open="shown !== null" :title="shown?.title ?? ''" size="sm" @update:open="(open) => { if (!open) shown = null }">
      <div v-if="shown" class="flex flex-col gap-3">
        <p>{{ shown.text }}</p>
        <UiCopyField :value="shown.value" :label="shown.label" />
      </div>
      <template #footer>
        <UiButton variant="primary" size="sm" class="h-11" @click="shown = null">Готово</UiButton>
      </template>
    </UiDialog>
  </AppPage>
</template>
