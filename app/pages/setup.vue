<script setup lang="ts">
import { setupInput } from '#shared/schemas/auth'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: 'Перше налаштування' })

const auth = useAuth()
const { values, errors, formError, pending, submit } = useForm(setupInput, { name: '', login: '', password: '' }, async (data) => {
  await $fetch('/api/setup', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo('/settings/accounts')
})
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">Перше налаштування</h1>
      <p class="mt-1 text-muted">Створіть обліковий запис адміністратора. Далі ви зможете запросити медсестер і лікарів.</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" label="Прізвище та ім’я" :error="errors['name']">
      <UiInput :id="field.id" v-model="values.name" autocomplete="name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="Логін" :error="errors['login']" help="Латинські літери, цифри, крапка. Наприклад, mazur.v">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="Пароль" :error="errors['password']" help="Щонайменше 8 символів">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">Створити адміністратора</UiButton>
  </form>
</template>
