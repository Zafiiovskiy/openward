<script setup lang="ts">
import { LOCALES, LOCALE_NAME, type Locale } from '#shared/i18n'
import { DEFAULT_LOCALIZATION, localizationInput } from '#shared/schemas/preferences'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('localization.title') })

/**
 * Settings › Мова: the language for everyone who hasn't chosen their own, and on the sign-in
 * page. Each person's own choice (the language row at the bottom of the menu) wins over it.
 */
const toast = useToast()
const auth = useAuth()
const i18n = useI18n()
const { data, refresh } = await useFetch('/api/settings/localization', { default: () => DEFAULT_LOCALIZATION })

const form = useForm(localizationInput, { ...data.value }, async (values) => {
  const result = await $fetch('/api/settings/localization', { method: 'PUT', body: values })
  await Promise.all([refresh(), auth.refresh()])
  toast.success(result.message)
})
const chosen = computed({ get: () => form.values.defaultLocale, set: (v: Locale) => { form.values.defaultLocale = v } })
const options = LOCALES.map((locale) => ({ value: locale, label: LOCALE_NAME[locale], icon: LOCALE_FLAG[locale] }))
const ownChoice = computed(() => i18n.info.value?.preference != null && i18n.info.value.preference !== form.values.defaultLocale)
</script>

<template>
  <AppPage :title="t('localization.title')">
    <form class="flex max-w-3xl flex-col gap-7" novalidate @submit.prevent="form.submit">
      <p class="max-w-[70ch] text-muted">{{ t('localization.intro') }}</p>
      <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>

      <UiField v-slot="f" :label="t('localization.defaultLabel')" :error="form.errors.value['defaultLocale']" :help="t('localization.data')">
        <UiIconSelect :id="f.id" v-model="chosen" class="sm:max-w-sm" :options="options" :aria-describedby="f.describedBy" />
      </UiField>
      <UiAlert v-if="ownChoice" tone="info">{{ t('localization.ownChoice') }}</UiAlert>

      <div class="flex flex-wrap gap-3">
        <UiButton type="submit" variant="primary" class="h-12" :disabled="form.pending.value">{{ t('common.save') }}</UiButton>
      </div>
    </form>
  </AppPage>
</template>
