<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { ROLE_LABEL } from '#shared/permissions'
import type { StationUser } from '#shared/types/auth'
import { HOME_PATH } from '#shared/routes'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'

/**
 * Hands the shared nurse-station PC to another person in two steps:
 * 1. choose who you are (everyone with a PIN, except whoever is signed in now),
 * 2. type your PIN; it signs in on the last digit.
 * `locked`: the station locked itself after being left idle. The page is covered, the dialog
 * can't be closed, and the person who was working is offered first, to come back with their PIN.
 */
const open = defineModel<boolean>('open', { required: true })
const { locked = false } = defineProps<{ locked?: boolean }>()
const auth = useAuth()
const toast = useToast()
const route = useRoute()

const people = ref<StationUser[]>([])
const chosen = ref<StationUser | null>(null)
const pin = ref('')
const error = ref('')
const pending = ref(false)
const pinStep = ref<{ focus: () => void }>()

const others = computed(() => {
  const me = auth.user.value?.id
  if (!locked) return people.value.filter((person) => person.id !== me)
  return [...people.value.filter((person) => person.id === me), ...people.value.filter((person) => person.id !== me)]
})
const length = computed(() => chosen.value?.pinLength ?? DEFAULT_PIN_LENGTH)

watch(open, async (isOpen) => {
  if (!isOpen) return
  await load()
}, { immediate: true })

async function load() {
  chosen.value = null
  pin.value = ''
  error.value = ''
  people.value = await $fetch('/api/auth/station-users')
}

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
  if (!chosen.value || pin.value.length !== length.value || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/switch', { method: 'POST', body: { userId: chosen.value.id, pin: pin.value } })
    await auth.refresh()
    open.value = false
    // The page looks the same for the next person: say plainly who is signed in now.
    toast.success(t('app.switchUser.done', { name: displayName(auth.user.value?.name ?? chosen.value.name) }))
    // The new person may not be allowed on this page; otherwise reload its data as them.
    if (route.meta.can && !auth.can(route.meta.can)) await navigateTo(HOME_PATH)
    else await refreshNuxtData()
  } catch (failure) {
    error.value = firstError(failure)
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
    :title="chosen ? t('app.switchUser.enterPin') : locked ? t('app.switchUser.locked') : t('app.switchUser.title')"
    :description="chosen ? undefined : locked ? t('app.switchUser.lockedText') : auth.user.value ? t('app.switchUser.signedIn', { name: auth.user.value.name }) : undefined"
    size="md"
    :blocking="locked"
  >
    <div v-if="!chosen" class="flex flex-col gap-2">
      <p v-if="!locked" class="text-sm font-medium">{{ t('app.switchUser.who') }}</p>
      <UiCardGrid v-if="others.length" tag="ul" min="230px">
        <li v-for="person in others" :key="person.id" class="min-w-0">
          <UiOptionCard
            :title="displayName(person.name)"
            :subtitle="t(ROLE_LABEL[person.role])"
            :avatar="{ name: person.name, src: person.avatar }"
            :aria-label="`${person.name}, ${t(ROLE_LABEL[person.role])}`"
            @click="choose(person)"
          />
        </li>
      </UiCardGrid>
      <p v-else-if="locked" class="text-muted">{{ t('app.switchUser.nobodyHasPin') }}</p>
      <p v-else class="text-muted">{{ t('app.switchUser.noOthers') }}</p>
    </div>

    <UiPinStep
      v-else
      ref="pinStep"
      v-model="pin"
      :name="chosen.name"
      :avatar="chosen.avatar"
      :detail="t(ROLE_LABEL[chosen.role])"
      :error="error"
      :length="length"
      :hint="t('app.switchUser.hint', { digits: pinDigits(length) })"
      @complete="signIn"
    >
      <template #person-action>
        <UiButton variant="quiet" size="sm" class="shrink-0" @click="back">{{ t('app.switchUser.otherPerson') }}</UiButton>
      </template>
    </UiPinStep>

    <template #footer>
      <UiButton v-if="!chosen" variant="quiet" size="sm" class="mr-auto h-11" @click="auth.logout()">{{ t('app.switchUser.signOut') }}</UiButton>
      <UiButton v-else variant="quiet" size="sm" class="mr-auto h-11" @click="back">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('common.back') }}
      </UiButton>
      <UiButton v-if="!locked" size="sm" class="h-11" @click="open = false">{{ t('common.cancel') }}</UiButton>
      <UiButton v-if="chosen" variant="primary" size="sm" class="h-11" :disabled="pending || pin.length !== length" @click="signIn">{{ locked ? t('app.switchUser.continue') : t('app.switchUser.signIn') }}</UiButton>
    </template>
  </UiDialog>
</template>
