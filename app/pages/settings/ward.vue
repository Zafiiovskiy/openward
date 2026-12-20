<script setup lang="ts">
import type { MessageKey } from '#shared/i18n'
import { wardInput } from '#shared/schemas/ward'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('admin.ward.title') })

/** Settings › Відділення: the ward's and hospital's names, as printed on the journal and reports. */
const toast = useToast()
const { data: info, refresh } = await useFetch('/api/ward/info', { key: 'ward-info', default: () => ({ name: '', hospital: null as string | null }) })
const form = useForm(wardInput, { name: info.value.name, hospital: info.value.hospital ?? '' }, async (data) => {
  const result = await $fetch<{ message: string }>('/api/ward', { method: 'PATCH', body: data })
  toast.success(result.message)
  await refresh()
})
const v = form.values as { name: string; hospital: string }
const LINKS: Record<string, { to: string; label: MessageKey }> = {
  rooms: { to: '/settings/rooms', label: 'menu.settingsMenu.items.rooms' },
  plan: { to: '/settings/floor-plan', label: 'menu.settingsMenu.items.floor-plan' },
}
</script>

<template>
  <AppPage :title="t('admin.ward.title')">
    <form class="flex max-w-2xl flex-col gap-5" novalidate @submit.prevent="form.submit">
      <p class="max-w-[70ch] text-muted">{{ t('admin.ward.intro') }}</p>
      <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>
      <UiField v-slot="f" :label="t('admin.ward.name')" :error="form.errors.value['name']" :help="t('admin.ward.nameHelp')">
        <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="t('admin.ward.hospital')" optional :error="form.errors.value['hospital']" :help="t('admin.ward.hospitalHelp')">
        <UiInput :id="f.id" v-model="v.hospital" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <div class="flex flex-wrap gap-3">
        <UiButton type="submit" variant="primary" class="h-12" :disabled="form.pending.value">{{ t('common.save') }}</UiButton>
      </div>
      <p class="text-[15px] text-muted">
        <UiMessage :text="t('admin.ward.more')">
          <template v-for="(link, name) in LINKS" :key="name" #[name]><NuxtLink :to="link.to" class="font-medium text-bp">{{ t(link.label) }}</NuxtLink></template>
        </UiMessage>
      </p>
    </form>
  </AppPage>
</template>
