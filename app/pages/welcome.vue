<script setup lang="ts">
import { firstLoginInput } from '#shared/schemas/auth'

definePageMeta({ layout: 'bare' })
useHead({ title: 'Перший вхід' })

const auth = useAuth()
const { values, errors, formError, pending, submit } = useForm(firstLoginInput, { password: '', pin: '' }, async (data) => {
  await $fetch('/api/auth/first-login', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo('/beds')
})
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">Вітаємо, {{ auth.user.value?.name }}</h1>
      <p class="mt-1 text-muted">Замініть тимчасовий пароль на свій і задайте PIN. PIN потрібен, щоб швидко змінити користувача на спільному комп’ютері та підписувати списання.</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" label="Новий пароль" :error="errors['password']" help="Щонайменше 8 символів">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" label="PIN" :error="errors['pin']" help="4–6 цифр, які знаєте лише ви">
      <UiInput :id="field.id" v-model="values.pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" class="max-w-40 tracking-[0.3em]" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">Зберегти й продовжити</UiButton>
  </form>
</template>
