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
const pinInput = ref<{ focus: () => void }>()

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
    nextTick(() => pinInput.value?.focus())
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
    width="600px"
  >
    <div v-if="!chosen" class="flex flex-col gap-2">
      <p class="text-sm font-medium">Хто ви?</p>
      <ul v-if="others.length" class="grid grid-cols-2 gap-2">
        <li v-for="person in others" :key="person.id">
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-xl border border-line-strong bg-paper px-3.5 py-3 text-left hover:border-bp hover:bg-bp-soft"
            @click="choose(person)"
          >
            <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-bp-soft text-sm font-semibold text-bp">{{ initials(person.name) }}</span>
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold">{{ person.name }}</span>
              <span class="text-[13px] leading-[18px] text-muted">{{ ROLE_LABEL[person.role] }}</span>
            </span>
          </button>
        </li>
      </ul>
      <p v-else class="text-muted">Інших людей із PIN поки немає. Вони з’являться тут після першого входу.</p>
    </div>

    <form v-else class="flex flex-col items-center gap-5 py-2" novalidate @submit.prevent="signIn">
      <div class="flex items-center gap-3 self-stretch rounded-xl bg-sheet px-3.5 py-3">
        <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-bp-soft text-sm font-semibold text-bp">{{ initials(chosen.name) }}</span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="font-semibold">{{ chosen.name }}</span>
          <span class="text-[13px] leading-[18px] text-muted">{{ ROLE_LABEL[chosen.role] }}</span>
        </span>
        <UiButton variant="quiet" size="sm" @click="back">Інша людина</UiButton>
      </div>
      <label for="switch-pin" class="sr-only">PIN для {{ chosen.name }}</label>
      <UiPinInput
        id="switch-pin"
        ref="pinInput"
        v-model="pin"
        :length="PIN_LENGTH"
        :invalid="Boolean(error)"
        :aria-describedby="error ? 'switch-pin-error' : undefined"
        autofocus
        @complete="signIn"
      />
      <p v-if="error" id="switch-pin-error" role="alert" class="text-[15px] font-medium text-danger">{{ error }}</p>
      <p v-else class="text-[15px] text-muted">{{ PIN_LENGTH }} цифри. Вхід відбудеться після останньої.</p>
    </form>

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
