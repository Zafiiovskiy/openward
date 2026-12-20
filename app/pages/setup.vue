<script setup lang="ts">
import { setupInput } from '#shared/schemas/auth'

definePageMeta({ layout: 'bare', public: true })
useHead({ title: () => t('app.setup.title') })

const auth = useAuth()
const { data: templates } = await useFetch('/api/templates', { default: () => [] })
const { values, errors, formError, pending, submit } = useForm(setupInput, { name: '', login: '', password: '', template: 'base' }, async (data) => {
  await $fetch('/api/setup', { method: 'POST', body: data })
  await auth.refresh()
  await navigateTo('/settings/accounts')
})
const template = computed({ get: () => values.template ?? 'base', set: (v: string) => { values.template = v } })
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <div>
      <h1 class="text-[26px] leading-8 font-semibold">{{ t('app.setup.title') }}</h1>
      <p class="mt-1 text-muted">{{ t('app.setup.intro') }}</p>
    </div>
    <UiAlert v-if="formError">{{ formError }}</UiAlert>
    <UiField v-slot="field" :label="t('app.account.name')" :error="errors['name']">
      <UiInput :id="field.id" v-model="values.name" autocomplete="name" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.account.login')" :error="errors['login']" :help="t('app.account.loginHelp', { example: 'mazur.v' })">
      <UiInput :id="field.id" v-model="values.login" autocomplete="username" autocapitalize="none" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.account.password')" :error="errors['password']" :help="t('app.account.passwordHelp')">
      <UiInput :id="field.id" v-model="values.password" type="password" autocomplete="new-password" :invalid="field.invalid" :aria-describedby="field.describedBy" />
    </UiField>
    <UiField v-slot="field" :label="t('app.setup.template')" :error="errors['template']" :help="t('app.setup.templateHelp')">
      <UiChoiceCards :id="field.id" v-model="template" :label="t('app.setup.templateLabel')" min="220px" :options="templates.map((option) => ({ value: option.key, label: option.name, description: option.description }))" />
    </UiField>
    <UiButton type="submit" variant="primary" :disabled="pending">{{ t('app.setup.submit') }}</UiButton>
  </form>
</template>
