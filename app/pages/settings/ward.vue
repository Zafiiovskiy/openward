<script setup lang="ts">
import { wardInput } from '#shared/schemas/ward'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'Відділення' })

/** Settings › Відділення: the ward's and hospital's names, as printed on the journal and reports. */
const toast = useToast()
const { data: info, refresh } = await useFetch('/api/ward/info', { key: 'ward-info', default: () => ({ name: '', hospital: null as string | null }) })
const form = useForm(wardInput, { name: info.value.name, hospital: info.value.hospital ?? '' }, async (data) => {
  const result = await $fetch<{ message: string }>('/api/ward', { method: 'PATCH', body: data })
  toast.success(result.message)
  await refresh()
})
const v = form.values as { name: string; hospital: string }
</script>

<template>
  <AppPage title="Відділення">
    <form class="flex max-w-2xl flex-col gap-5" novalidate @submit.prevent="form.submit">
      <p class="max-w-[70ch] text-muted">Як відділення і лікарня називаються в шапці надрукованого журналу та звітів.</p>
      <UiAlert v-if="form.formError.value">{{ form.formError.value }}</UiAlert>
      <UiField v-slot="f" label="Назва відділення" :error="form.errors.value['name']" help="Наприклад, «Відділення онкогематології, 5 поверх»">
        <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Лікарня" optional :error="form.errors.value['hospital']" help="Повна назва закладу">
        <UiInput :id="f.id" v-model="v.hospital" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <div class="flex flex-wrap gap-3">
        <UiButton type="submit" variant="primary" class="h-12" :disabled="form.pending.value">Зберегти</UiButton>
      </div>
      <p class="text-[15px] text-muted">Палати, ліжка й план поверху — у <NuxtLink to="/settings/rooms" class="font-medium text-bp">Палати та ліжка</NuxtLink> і <NuxtLink to="/settings/floor-plan" class="font-medium text-bp">План поверху</NuxtLink>.</p>
    </form>
  </AppPage>
</template>
