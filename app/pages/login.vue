<script setup lang="ts">
import { loginInput } from '#shared/schemas/auth'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: 'Вхід' })

const route = useRoute()
const auth = useAuth()
const { values, errors, formError, pending, submit } = useForm(loginInput, { login: '', password: '' }, async (data) => {
  await $fetch('/api/auth/login', { method: 'POST', body: data })
  await auth.refresh()
  const next = typeof route.query['next'] === 'string' && route.query['next'].startsWith('/') ? route.query['next'] : '/beds'
  await navigateTo(next)
})
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <h1 class="text-[26px] leading-8 font-semibold">Вхід</h1>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" label="Логін" :error="errors['login']">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="Пароль" :error="errors['password']">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="current-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">Увійти</UiButton>
    <p class="text-sm text-muted">Забули пароль? Попросіть адміністратора відділення скинути його.</p>
  </form>
</template>
