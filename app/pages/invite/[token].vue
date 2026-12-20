<script setup lang="ts">
import { acceptInviteInput } from '#shared/schemas/auth'
import { ROLE_LABEL } from '#shared/permissions'
import { HOME_PATH, LOGIN_PATH } from '#shared/routes'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: () => t('app.invite.title') })

const route = useRoute()
const auth = useAuth()
const token = String(route.params['token'] ?? '')
const { data: invite, error } = await useFetch('/api/invites/check', { query: { token } })

const { values, errors, formError, pending, submit } = useForm(acceptInviteInput, { token, name: '', login: '', password: '', pin: '' }, async (data) => {
  await $fetch('/api/invites/accept', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo(HOME_PATH)
})
</script>

<template>
  <div v-if="error" class="flex flex-col gap-4">
    <h1 class="text-[26px] leading-8 font-semibold">{{ t('app.invite.invalid') }}</h1>
    <p class="text-muted">{{ apiErrors(error)[0]?.message ?? t('app.invite.askAgain') }}</p>
    <UiButton :to="LOGIN_PATH">{{ t('app.invite.toLogin') }}</UiButton>
  </div>
  <form v-else-if="invite" class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">{{ t('app.invite.heading') }}</h1>
      <p class="mt-1 text-muted">{{ t('app.invite.role') }} <b class="font-semibold text-ink">{{ t(ROLE_LABEL[invite.role]) }}</b>. {{ t('app.invite.fillIn') }}</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" :label="t('app.account.name')" :error="errors['name']">
      <UiInput :id="field.id" v-model="values.name" autocomplete="name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.account.login')" :error="errors['login']" :help="t('app.account.loginHelp', { example: 'petrenko.o' })">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.account.password')" :error="errors['password']" :help="t('app.account.passwordHelp')">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="PIN" :error="errors['pin']" :help="t('app.account.pinForSwitching', { digits: pinDigits(auth.security.value.pinLength) })">
      <UiPinInput :id="field.id" v-model="values.pin" :length="auth.security.value.pinLength" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">{{ t('app.invite.submit') }}</UiButton>
  </form>
</template>
