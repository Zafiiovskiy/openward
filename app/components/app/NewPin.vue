<script setup lang="ts">
import { changePinInput } from '#shared/schemas/auth'

/**
 * The ward moved to PINs of another length (Settings › Безпека): asks the person signed in to
 * choose a new PIN. "Пізніше" closes it until the next sign-in or switch; the old PIN still works.
 */
const auth = useAuth()
const toast = useToast()
const open = ref(true)
const length = computed(() => auth.security.value.pinLength)
const form = useForm(changePinInput, { pin: '' }, async (data) => {
  await $fetch('/api/auth/pin', { method: 'POST', body: data })
  toast.success(t('app.newPin.done'))
  open.value = false
  await auth.refresh()
})
watch(() => auth.user.value?.id, () => { open.value = true; form.values.pin = '' })
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t('app.newPin.title')"
    :description="t('app.newPin.description', { count: length })"
    size="sm"
    :submit-label="t('app.newPin.submit')"
    :cancel-label="t('app.newPin.later')"
    :pending="form.pending.value"
    :error="form.formError.value"
    @submit="form.submit"
  >
    <UiField v-slot="field" :label="t('app.newPin.label', { name: auth.user.value?.name ?? '' })" :error="form.errors.value['pin']" :help="t('app.account.pinOnlyYou', { digits: pinDigits(length) })">
      <UiPinInput :id="field.id" v-model="form.values.pin" :length="length" :invalid="field.invalid" :aria-describedby="field.describedBy" autofocus />
    </UiField>
  </UiFormDialog>
</template>
