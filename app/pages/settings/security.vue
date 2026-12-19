<script setup lang="ts">
import { DEFAULT_SECURITY, securityInput } from '#shared/schemas/settings'
import type { SecurityOverview } from '#shared/types/settings'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'Безпека' })

/**
 * Settings › Безпека: how long the shared station may stay idle before it locks, and how many
 * digits PINs have. A longer PIN applies to new PINs; people with the old length are asked to
 * choose a new one and keep using the old one until they do.
 */
const toast = useToast()
const auth = useAuth()
const { data, refresh } = await useFetch<SecurityOverview>('/api/settings/security', { default: () => ({ settings: DEFAULT_SECURITY, people: { withPin: 0, otherLength: 0 } }) })

const LOCK = [0, 5, 10, 15, 30] as const
const lockWords = (m: number) => (m ? `${m} хв` : 'Не блокувати')
const lockHelp: Record<number, string> = {
  0: 'Бачить лише персонал',
  5: 'Повз пост ходять батьки',
  10: 'Звичайний пост',
  15: 'Процедури поруч',
  30: 'Кабінет замикається',
}

const form = useForm(securityInput, { ...data.value.settings }, async (values) => {
  const result = await $fetch<{ message: string }>('/api/settings/security', { method: 'PUT', body: values })
  toast.success(result.message)
  await Promise.all([refresh(), auth.refresh()])
})
const lock = computed({ get: () => String(form.values.lockAfterMinutes), set: (v: string) => { form.values.lockAfterMinutes = Number(v) } })
const lockOptions = computed(() => {
  const list: number[] = [...LOCK]
  if (!list.includes(form.values.lockAfterMinutes)) list.push(form.values.lockAfterMinutes)
  return list.map((m) => ({ value: String(m), label: lockWords(m), description: lockHelp[m] ?? 'Задано через API' }))
})
const pinLength = computed({ get: () => String(form.values.pinLength), set: (v: string) => { form.values.pinLength = Number(v) as 4 | 6 } })
const changesLength = computed(() => form.values.pinLength !== data.value.settings.pinLength)
const otherAfterSave = computed(() => (changesLength.value ? data.value.people.withPin - data.value.people.otherLength : data.value.people.otherLength))
</script>

<template>
  <AppPage title="Безпека">
    <form class="flex max-w-3xl flex-col gap-7" novalidate @submit.prevent="form.submit">
      <p class="max-w-[70ch] text-muted">Спільний комп’ютер на посту бачать не лише медсестри. Тут задається, коли він блокується сам і яким має бути PIN.</p>
      <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>

      <UiField v-slot="f" label="Блокувати екран, якщо ним не користувалися" :error="form.errors.value['lockAfterMinutes']" help="Заблокований екран повністю закритий. Продовжити може будь-хто зі своїм PIN.">
        <UiChoiceCards :id="f.id" v-model="lock" label="Блокувати екран через" min="136px" :options="lockOptions" />
      </UiField>

      <UiField v-slot="f" label="Довжина PIN" :error="form.errors.value['pinLength']">
        <UiChoiceCards
          :id="f.id"
          v-model="pinLength"
          label="Довжина PIN"
          min="220px"
          :options="[{ value: '4', label: '4 цифри', description: 'Швидше вводити вночі' }, { value: '6', label: '6 цифр', description: 'Важче підгледіти й вгадати' }]"
        />
      </UiField>
      <UiAlert v-if="otherAfterSave > 0" tone="info">
        Мають PIN іншої довжини: {{ otherAfterSave }} з {{ data.people.withPin }}. Старий PIN діятиме, доки людина не задасть новий; застосунок попросить її про це після входу.
      </UiAlert>

      <div class="flex flex-wrap gap-3">
        <UiButton type="submit" variant="primary" class="h-12" :disabled="form.pending.value">Зберегти</UiButton>
      </div>
      <p class="text-[15px] text-muted">Хто що робив і коли — у <NuxtLink to="/settings/audit" class="font-medium text-bp">Журналі дій</NuxtLink>.</p>
    </form>
  </AppPage>
</template>
