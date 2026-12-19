<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { PIN_LENGTH } from '#shared/schemas/auth'
import { ROLE_LABEL } from '#shared/permissions'
import type { StationUser } from '#shared/types/auth'

/**
 * Hands the shared nurse-station PC to another person in two steps:
 * 1. choose who you are (everyone with a PIN, except whoever is signed in now),
 * 2. type your PIN; it signs in on the last digit.
 */
const open = defineModel<boolean>('open', { required: true })
const auth = useAuth()
const route = useRoute()

const people = ref<StationUser[]>([])
const chosen = ref<StationUser | null>(null)
const pin = ref('')
const error = ref('')
const pending = ref(false)
const pinStep = ref<{ focus: () => void }>()

const others = computed(() => people.value.filter((person) => person.id !== auth.user.value?.id))

watch(open, async (isOpen) => {
  if (!isOpen) return
  chosen.value = null
  pin.value = ''
  error.value = ''
  people.value = await $fetch('/api/auth/station-users')
})

function choose(person: StationUser) {
  chosen.value = person
  pin.value = ''
  error.value = ''
}

function back() {
  chosen.value = null
  error.value = ''
}

async function signIn() {
  if (!chosen.value || pin.value.length !== PIN_LENGTH || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/switch', { method: 'POST', body: { userId: chosen.value.id, pin: pin.value } })
    await auth.refresh()
    open.value = false
    // The new person may not be allowed on this page; otherwise reload its data as them.
    if (route.meta.can && !auth.can(route.meta.can)) await navigateTo('/beds')
    else await refreshNuxtData()
  } catch (failure) {
    error.value = apiErrors(failure)[0]?.message ?? GENERIC_ERROR
    pin.value = ''
    nextTick(() => pinStep.value?.focus())
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="chosen ? 'Введіть PIN' : 'Змінити користувача'"
    :description="!chosen && auth.user.value ? `Зараз увійшли: ${auth.user.value.name}` : undefined"
    size="md"
  >
    <div v-if="!chosen" class="flex flex-col gap-2">
      <p class="text-sm font-medium">Хто ви?</p>
      <UiCardGrid v-if="others.length" tag="ul" min="230px">
        <li v-for="person in others" :key="person.id" class="min-w-0">
          <UiOptionCard
            :title="displayName(person.name)"
            :subtitle="ROLE_LABEL[person.role]"
            :avatar="initials(person.name)"
            :aria-label="`${person.name}, ${ROLE_LABEL[person.role]}`"
            @click="choose(person)"
          />
        </li>
      </UiCardGrid>
      <p v-else class="text-muted">Інших людей із PIN поки немає. Вони з’являться тут після першого входу.</p>
    </div>

    <UiPinStep
      v-else
      ref="pinStep"
      v-model="pin"
      :name="chosen.name"
      :detail="ROLE_LABEL[chosen.role]"
      :error="error"
      hint="4 цифри. Вхід відбудеться після останньої."
      @complete="signIn"
    >
      <template #person-action>
        <UiButton variant="quiet" size="sm" class="shrink-0" @click="back">Інша людина</UiButton>
      </template>
    </UiPinStep>

    <template #footer>
      <UiButton v-if="!chosen" variant="quiet" size="sm" class="mr-auto h-11" @click="auth.logout()">Вийти</UiButton>
      <UiButton v-else variant="quiet" size="sm" class="mr-auto h-11" @click="back">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />Назад
      </UiButton>
      <UiButton size="sm" class="h-11" @click="open = false">Скасувати</UiButton>
      <UiButton v-if="chosen" variant="primary" size="sm" class="h-11" :disabled="pending || pin.length !== PIN_LENGTH" @click="signIn">Увійти</UiButton>
    </template>
  </UiDialog>
</template>
