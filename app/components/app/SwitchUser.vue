<script setup lang="ts">
import { z } from 'zod'
import { pin } from '#shared/schemas/auth'
import { ROLE_LABEL } from '#shared/permissions'
import type { StationUser } from '#shared/types/auth'

/** Hands the shared nurse-station PC to another person: choose who you are, enter your PIN. */
const open = defineModel<boolean>('open', { required: true })
const auth = useAuth()
const route = useRoute()
const people = ref<StationUser[]>([])
const { values, errors, formError, pending, submit } = useForm(
  z.object({ userId: z.string().min(1, 'Оберіть, хто ви'), pin }),
  { userId: '', pin: '' },
  async (data) => {
    await $fetch('/api/auth/switch', { method: 'POST', body: data })
    await auth.refresh()
    open.value = false
    // The new person may not be allowed on this page; otherwise reload its data as them.
    if (route.meta.can && !auth.can(route.meta.can)) await navigateTo('/beds')
    else await refreshNuxtData()
  },
)

watch(open, async (isOpen) => {
  if (!isOpen) return
  values.userId = ''
  values.pin = ''
  people.value = await $fetch('/api/auth/station-users')
})
const choices = computed(() => people.value
  .filter((p) => p.id !== auth.user.value?.id)
  .map((p) => ({ value: p.id, label: p.name, description: ROLE_LABEL[p.role] })))
</script>

<template>
  <UiDialog v-model:open="open" title="Змінити користувача" :description="auth.user.value ? `Зараз увійшли: ${auth.user.value.name}` : undefined" width="640px">
    <form id="switch-user" class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <UiAlert v-if="formError">{{ formError }}</UiAlert>
      <div class="flex flex-col gap-2">
        <span class="text-sm font-medium">Хто ви?</span>
        <UiChoiceCards v-if="choices.length" v-model="values.userId" label="Хто ви?" :options="choices" />
        <p v-else class="text-muted">Інших людей із PIN поки немає. Вони з’являться тут після першого входу.</p>
        <p v-if="errors['userId']" class="text-sm font-medium text-danger">{{ errors['userId'] }}</p>
      </div>
      <UiField v-slot="field" label="PIN" :error="errors['pin']">
        <UiInput :id="field.id" v-model="values.pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" class="max-w-40 tracking-[0.3em]" :invalid="field.invalid" :aria-describedby="field.describedBy" />
      </UiField>
    </form>
    <template #footer>
      <UiButton variant="quiet" size="sm" class="mr-auto h-11" @click="auth.logout()">Вийти</UiButton>
      <UiButton size="sm" class="h-11" @click="open = false">Скасувати</UiButton>
      <UiButton type="submit" form="switch-user" variant="primary" size="sm" class="h-11" :disabled="pending">Змінити</UiButton>
    </template>
  </UiDialog>
</template>
