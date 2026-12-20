<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { ROLE_LABEL } from '#shared/permissions'
import type { StationUser } from '#shared/types/auth'
import type { ThisStation } from '#shared/types/stations'

/**
 * Signing in at a station (a ward computer made one in Settings › Пости): "Хто працює?", the
 * people as cards, then their PIN; no password. "Увійти з паролем" is always there for someone
 * without a PIN yet or on a station that was revoked. Reads the people again when the
 * connection comes back.
 */
const { station } = defineProps<{ station: ThisStation }>()
const emit = defineEmits<{ password: [] }>()
const route = useRoute()
const auth = useAuth()
const toast = useToast()

const people = ref<StationUser[]>([])
const chosen = ref<StationUser | null>(null)
const pin = ref('')
const error = ref('')
const pending = ref(false)
const pinStep = ref<{ focus: () => void }>()
const length = computed(() => chosen.value?.pinLength ?? 4)

async function load() {
  try {
    people.value = await $fetch<StationUser[]>('/api/station/people')
  } catch {
    people.value = []
  }
}
onMounted(() => {
  void load()
  window.addEventListener('openward:reconnected', load)
})
onBeforeUnmount(() => window.removeEventListener('openward:reconnected', load))

function choose(person: StationUser) {
  chosen.value = person
  pin.value = ''
  error.value = ''
}

async function signIn() {
  if (!chosen.value || pin.value.length !== length.value || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await $fetch('/api/station/sign-in', { method: 'POST', body: { userId: chosen.value.id, pin: pin.value } })
    await auth.refresh()
    toast.success(t('app.switchUser.done', { name: displayName(auth.user.value?.name ?? chosen.value.name) }))
    const next = typeof route.query['next'] === 'string' && route.query['next'].startsWith('/') ? route.query['next'] : '/beds'
    await navigateTo(next)
  } catch (failure) {
    error.value = apiErrors(failure)[0]?.message ?? genericError()
    pin.value = ''
    nextTick(() => pinStep.value?.focus())
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">{{ t('station.signIn.title') }}</h1>
      <p class="mt-1 min-w-0 text-muted">{{ t('station.signIn.subtitle', { name: station.name }) }}</p>
    </div>

    <template v-if="!chosen">
      <UiCardGrid v-if="people.length" tag="ul" min="200px">
        <li v-for="person in people" :key="person.id" class="min-w-0">
          <UiOptionCard
            :title="displayName(person.name)"
            :subtitle="t(ROLE_LABEL[person.role])"
            :avatar="{ name: person.name, src: person.avatar }"
            :aria-label="`${person.name}, ${t(ROLE_LABEL[person.role])}`"
            @click="choose(person)"
          />
        </li>
      </UiCardGrid>
      <p v-else class="text-muted">{{ t('station.signIn.nobody') }}</p>
      <div><UiButton variant="quiet" size="sm" class="h-11" @click="emit('password')">{{ t('station.signIn.withPassword') }}</UiButton></div>
    </template>

    <template v-else>
      <UiPinStep
        ref="pinStep"
        v-model="pin"
        :name="chosen.name"
        :avatar="chosen.avatar"
        :detail="t(ROLE_LABEL[chosen.role])"
        :length="length"
        :error="error"
        :hint="t('station.signIn.hint', { digits: pinDigits(length) })"
        @complete="signIn"
      >
        <template #person-action>
          <UiButton variant="quiet" size="sm" class="shrink-0" @click="chosen = null">{{ t('station.signIn.other') }}</UiButton>
        </template>
      </UiPinStep>
      <div class="flex flex-wrap items-center gap-3">
        <UiButton variant="quiet" size="sm" class="mr-auto h-11" @click="chosen = null">
          <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('common.back') }}
        </UiButton>
        <UiButton variant="primary" size="sm" class="h-11" :disabled="pending || pin.length !== length" @click="signIn">{{ t('station.signIn.submit') }}</UiButton>
      </div>
    </template>
  </div>
</template>
