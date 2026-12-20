<script setup lang="ts">
import type { MessageKey } from '#shared/i18n'
import type { PinLength } from '#shared/schemas/auth'
import { DEFAULT_SECURITY, LOCK_MINUTES, securityInput } from '#shared/schemas/settings'
import type { SecurityOverview } from '#shared/types/settings'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('admin.security.title') })

/**
 * Settings › Безпека: how long the shared station may stay idle before it locks, and how many
 * digits PINs have. A longer PIN applies to new PINs; people with the old length are asked to
 * choose a new one and keep using the old one until they do.
 */
const toast = useToast()
const auth = useAuth()
const { data, refresh } = await useFetch<SecurityOverview>('/api/settings/security', { default: () => ({ settings: DEFAULT_SECURITY, people: { withPin: 0, otherLength: 0 } }) })

const lockWords = (m: number) => (m ? t('common.minutesShort', { count: m }) : t('admin.security.never'))
const lockHelp: Record<number, MessageKey> = {
  '0': 'admin.security.lockHelp.0',
  '5': 'admin.security.lockHelp.5',
  '10': 'admin.security.lockHelp.10',
  '15': 'admin.security.lockHelp.15',
  '30': 'admin.security.lockHelp.30',
}

const form = useForm(securityInput, { ...data.value.settings }, async (values) => {
  const result = await $fetch<{ message: string }>('/api/settings/security', { method: 'PUT', body: values })
  toast.success(result.message)
  await Promise.all([refresh(), auth.refresh()])
})
const lock = computed({ get: () => String(form.values.lockAfterMinutes), set: (v: string) => { form.values.lockAfterMinutes = Number(v) } })
const lockOptions = computed(() => {
  const list: number[] = [...LOCK_MINUTES]
  if (!list.includes(form.values.lockAfterMinutes)) list.push(form.values.lockAfterMinutes)
  return list.map((m) => ({ value: String(m), label: lockWords(m), description: t(lockHelp[m] ?? 'admin.security.viaApi') }))
})
const pinLength = computed({ get: () => String(form.values.pinLength), set: (v: string) => { form.values.pinLength = Number(v) as PinLength } })
const changesLength = computed(() => form.values.pinLength !== data.value.settings.pinLength)
const pinOptions = computed(() => [
  { value: '4', label: pinDigits(4), description: t('admin.security.fourHelp') },
  { value: '6', label: pinDigits(6), description: t('admin.security.sixHelp') },
])
const otherAfterSave = computed(() => (changesLength.value ? data.value.people.withPin - data.value.people.otherLength : data.value.people.otherLength))
</script>

<template>
  <AppPage :title="t('admin.security.title')">
    <form class="flex max-w-3xl flex-col gap-7" novalidate @submit.prevent="form.submit">
      <p class="max-w-[70ch] text-muted">{{ t('admin.security.intro') }}</p>
      <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>

      <UiField v-slot="f" :label="t('admin.security.lock')" :error="form.errors.value['lockAfterMinutes']" :help="t('admin.security.lockHelpText')">
        <UiChoiceCards :id="f.id" v-model="lock" :label="t('admin.security.lockCards')" min="136px" :options="lockOptions" />
      </UiField>

      <UiField v-slot="f" :label="t('admin.security.pinLength')" :error="form.errors.value['pinLength']">
        <UiChoiceCards
          :id="f.id"
          v-model="pinLength"
          :label="t('admin.security.pinLength')"
          min="220px"
          :options="pinOptions"
        />
      </UiField>
      <UiAlert v-if="otherAfterSave > 0" tone="info">
        {{ t('admin.security.otherLength', { count: otherAfterSave, total: data.people.withPin }) }}
      </UiAlert>

      <div class="flex flex-wrap gap-3">
        <UiButton type="submit" variant="primary" class="h-12" :disabled="form.pending.value">{{ t('common.save') }}</UiButton>
      </div>
      <p class="text-[15px] text-muted">
        <UiMessage :text="t('admin.security.auditLink')">
          <template #link><NuxtLink to="/settings/audit" class="font-medium text-bp">{{ t('admin.security.auditLinkText') }}</NuxtLink></template>
        </UiMessage>
      </p>
    </form>
  </AppPage>
</template>
