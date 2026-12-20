<script setup lang="ts">
import { firstLoginInput } from '#shared/schemas/auth'
import { HOME_PATH } from '#shared/routes'

definePageMeta({ layout: 'bare' })
useHead({ title: () => t('app.welcome.title') })

const auth = useAuth()
const { values, errors, formError, pending, submit } = useForm(firstLoginInput, { password: '', pin: '' }, async (data) => {
  await $fetch('/api/auth/first-login', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo(HOME_PATH)
})
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">{{ t('app.welcome.greeting', { name: auth.user.value?.name ?? '' }) }}</h1>
      <p class="mt-1 text-muted">{{ t('app.welcome.intro') }}</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" :label="t('app.account.newPassword')" :error="errors['password']" :help="t('app.account.passwordHelp')">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="PIN" :error="errors['pin']" :help="t('app.account.pinOnlyYou', { digits: pinDigits(auth.security.value.pinLength) })">
      <UiPinInput :id="field.id" v-model="values.pin" :length="auth.security.value.pinLength" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">{{ t('app.welcome.submit') }}</UiButton>
  </form>
</template>
