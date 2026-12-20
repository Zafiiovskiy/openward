<script setup lang="ts">
import { loginInput } from '#shared/schemas/auth'
import type { ThisStation } from '#shared/types/stations'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: () => t('app.login.title') })

const route = useRoute()
const auth = useAuth()
/** A station (Settings › Пости) opens to "Хто працює?"; the password form stays one click away. */
const station = ref<ThisStation | null>(null)
const withPassword = ref(false)
async function readStation() {
  station.value = await $fetch<{ station: ThisStation | null }>('/api/station').then((r) => r.station).catch(() => station.value)
}
onMounted(() => {
  void readStation()
  window.addEventListener('openward:reconnected', readStation)
})
onBeforeUnmount(() => window.removeEventListener('openward:reconnected', readStation))
const { values, errors, formError, pending, submit } = useForm(loginInput, { login: '', password: '' }, async (data) => {
  await $fetch('/api/auth/login', { method: 'POST', body: data })
  await auth.refresh()
  const next = typeof route.query['next'] === 'string' && route.query['next'].startsWith('/') ? route.query['next'] : '/beds'
  await navigateTo(next)
})
</script>

<template>
  <AppStationSignIn v-if="station && !withPassword" :station="station" @password="withPassword = true" />
  <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <h1 class="text-[26px] leading-8 font-semibold">{{ t('app.login.title') }}</h1>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" :label="t('app.account.login')" :error="errors['login']">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.account.password')" :error="errors['password']">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="current-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">{{ t('app.login.submit') }}</UiButton>
    <p class="text-sm text-muted">{{ t('app.login.forgot') }}</p>
    <div v-if="station"><UiButton variant="quiet" size="sm" class="h-11" @click="withPassword = false">{{ t('station.signIn.withPin') }}</UiButton></div>
  </form>
</template>
