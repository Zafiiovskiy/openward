<script setup lang="ts">
import { signDraftsInput } from '#shared/schemas/administrations'
import type { WriteOffDraft } from '#shared/types/administrations'
import { intlLocale } from '#shared/i18n'
import { quantityText } from '#shared/utils/plural'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'administrations.write' })
useHead({ title: () => t('ward.drafts.title') })

/**
 * На підпис: write-offs an agent or a colleague prepared from a list, waiting for the nurse who
 * gave the doses. They check them, pick what to sign, and sign all of it with one PIN; only then
 * are they journal lines, in their name. Wrong ones are discarded.
 */
const auth = useAuth()
const toast = useToast()
const { confirm } = useConfirm()
const drafts = useDrafts()
await drafts.refresh()
const problem = ref('')

const signable = computed(() => drafts.list.value.filter((d) => !d.stale))
const chosen = ref<string[]>([])
watch(signable, (list) => { chosen.value = list.map((d) => d.id) }, { immediate: true })
const picked = (id: string) => computed({
  get: () => chosen.value.includes(id),
  set: (on: boolean) => { chosen.value = on ? [...chosen.value, id] : chosen.value.filter((x) => x !== id) },
})
const rows = computed(() => drafts.list.value.map((d) => ({ ...d, model: picked(d.id) })))
const all = computed({
  get: () => signable.value.length > 0 && chosen.value.length === signable.value.length,
  set: (on: boolean) => { chosen.value = on ? signable.value.map((d) => d.id) : [] },
})

const when = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const amount = (d: WriteOffDraft) => quantityText(d.quantity, d.unit)
const prepared = (d: WriteOffDraft) => [t('ward.drafts.preparedBy', { name: displayName(d.preparedBy) }), d.preparedVia && t('ward.drafts.preparedVia', { key: d.preparedVia })].filter(Boolean).join(' ')

const signOpen = ref(false)
const f = useSignedForm(signDraftsInput.omit({ pin: true }), { ids: [] as string[] }, (data, pin) => $fetch('/api/drafts/sign', { method: 'POST', body: { ...data, pin } }), async () => {
  signOpen.value = false
  await refreshNuxtData()
})
function openSign() {
  problem.value = ''
  f.reset({ ids: [...chosen.value] })
  signOpen.value = true
}
const signing = computed(() => drafts.list.value.filter((d) => (f.values as { ids: string[] }).ids.includes(d.id)))

async function discard(d: WriteOffDraft) {
  problem.value = ''
  if (!(await confirm({ title: t('ward.drafts.discardTitle'), text: t('ward.drafts.discardText', { drug: `${d.drug} ${amount(d)}`, patient: d.patient }), confirmLabel: t('ward.drafts.discard'), danger: true }))) return
  try {
    const result = await $fetch<{ message: string }>('/api/drafts/discard', { method: 'POST', body: { ids: [d.id] } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await refreshNuxtData()
  }
}
const actions = (d: WriteOffDraft): MenuItem[] => [{ label: t('ward.drafts.discard'), danger: true, select: () => discard(d) }]
</script>

<template>
  <AppPage :title="t('ward.drafts.title')">
    <template v-if="drafts.list.value.length" #actions>
      <UiButton variant="primary" class="h-12" :disabled="!chosen.length" @click="openSign">{{ t('ward.drafts.signCount', { count: chosen.length }) }}</UiButton>
    </template>

    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('ward.drafts.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiEmptyState v-if="!drafts.list.value.length" :title="t('ward.drafts.empty')" :text="t('ward.drafts.emptyText')" />
      <template v-else>
        <UiCheckbox v-if="signable.length > 1" v-model="all" :label="t('ward.drafts.selectAll')" />
        <ul class="flex flex-col divide-y divide-line rounded-xl border border-line">
          <li v-for="d in rows" :key="d.id" class="flex min-w-0 items-center gap-3 py-2 pr-1 pl-3" :class="d.stale && 'text-muted'">
            <div class="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] md:items-center">
              <div v-if="!d.stale" class="min-w-0"><UiCheckbox v-model="d.model.value" :label="d.patient" :help="`${d.bed} · ${when(d.givenAt)}`" /></div>
              <span v-else class="flex min-w-0 flex-col pl-9">
                <span class="truncate font-semibold" :title="`${d.patient}, ${d.historyNo}`">{{ d.patient }}</span>
                <span class="truncate text-[13px] leading-[18px]">{{ d.bed }} · {{ when(d.givenAt) }}</span>
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="truncate" :title="[d.drug, d.detail].filter(Boolean).join(', ')"><span class="font-semibold">{{ amount(d) }}</span> {{ d.drug }}</span>
                <span v-if="d.detail" class="truncate text-[13px] leading-[18px] text-muted">{{ d.detail }}</span>
              </span>
              <span class="flex min-w-0 flex-col text-[13px] leading-[18px] text-muted">
                <span v-if="d.givenByName && d.givenBy !== auth.user.value?.id" class="truncate">{{ t('ward.drafts.givenBy', { name: displayName(d.givenByName) }) }}</span>
                <span class="truncate" :title="prepared(d)">{{ prepared(d) }}</span>
                <span v-if="d.stale" class="line-clamp-2 text-danger">{{ t('ward.drafts.stale') }}</span>
              </span>
              <!-- What the one who prepared it wants checked ("о пів на третю" read as 14:30): the whole line, never cut. -->
              <p v-if="d.note" class="rounded-lg bg-sheet px-3 py-1.5 text-[15px] leading-[21px] md:col-span-3">{{ d.note }}</p>
            </div>
            <UiMenu :label="t('ward.drafts.select', { patient: d.patient, drug: d.drug })" :items="actions(d)" />
          </li>
        </ul>
      </template>
    </div>

    <UiSignDialog
      v-model:open="signOpen"
      v-model:step="f.step.value"
      :title="t('ward.drafts.title')"
      size="md"
      :submit-label="t('ward.drafts.signCount', { count: signing.length })"
      :signer="auth.user.value?.name ?? ''"
      :sign-detail="t('ward.drafts.signDetail', { count: signing.length })"
      :form-error="f.formError.value || Object.values(f.errors.value)[0]"
      :pin-error="f.pinError.value"
      :pending="f.pending.value"
      @next="f.next"
      @sign="f.sign"
    >
      <ul class="flex flex-col divide-y divide-line rounded-xl border border-line">
        <li v-for="d in signing" :key="d.id" class="flex min-w-0 items-baseline gap-3 px-4 py-2">
          <span class="w-24 shrink-0 text-[15px] text-muted">{{ when(d.givenAt) }}</span>
          <span class="min-w-0 flex-1 truncate" :title="`${d.patient}: ${amount(d)} ${d.drug}`"><span class="font-semibold">{{ d.patient }}</span>: {{ amount(d) }} {{ d.drug }}</span>
        </li>
      </ul>
    </UiSignDialog>
  </AppPage>
</template>
