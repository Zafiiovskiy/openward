<script setup lang="ts">
import { acceptInviteInput } from '#shared/schemas/auth'
import { ROLE_LABEL } from '#shared/permissions'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: 'Запрошення' })

const route = useRoute()
const auth = useAuth()
const token = String(route.params['token'] ?? '')
const { data: invite, error } = await useFetch('/api/invites/check', { query: { token } })

const { values, errors, formError, pending, submit } = useForm(acceptInviteInput, { token, name: '', login: '', password: '', pin: '' }, async (data) => {
  await $fetch('/api/invites/accept', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo('/beds')
})
</script>

<template>
  <div v-if="error" class="flex flex-col gap-4">
    <h1 class="text-[26px] leading-8 font-semibold">Запрошення недійсне</h1>
    <p class="text-muted">{{ apiErrors(error)[0]?.message ?? 'Попросіть адміністратора відділення надіслати нове.' }}</p>
    <UiButton to="/login">Перейти до входу</UiButton>
  </div>
  <form v-else-if="invite" class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">Вас запрошено до OpenWard</h1>
      <p class="mt-1 text-muted">Роль: <b class="font-semibold text-ink">{{ ROLE_LABEL[invite.role] }}</b>. Заповніть дані, щоб створити обліковий запис.</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" label="Прізвище та ім’я" :error="errors['name']">
      <UiInput :id="field.id" v-model="values.name" autocomplete="name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="Логін" :error="errors['login']" help="Латинські літери, цифри, крапка. Наприклад, petrenko.o">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="Пароль" :error="errors['password']" help="Щонайменше 8 символів">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="PIN" :error="errors['pin']" help="4–6 цифр для швидкої зміни користувача й підпису">
      <UiInput :id="field.id" v-model="values.pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" class="max-w-40 tracking-[0.3em]" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">Створити обліковий запис</UiButton>
  </form>
</template>
