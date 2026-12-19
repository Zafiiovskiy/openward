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
  toast.success('PIN змінено')
  open.value = false
  await auth.refresh()
})
watch(() => auth.user.value?.id, () => { open.value = true; form.values.pin = '' })
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    title="Новий PIN"
    :description="`Відділення перейшло на PIN із ${pinDigits(length).replace('цифри', 'цифр')}. Старий PIN поки діє.`"
    size="sm"
    submit-label="Змінити PIN"
    cancel-label="Пізніше"
    :pending="form.pending.value"
    :error="form.formError.value"
    @submit="form.submit"
  >
    <UiField v-slot="field" :label="`Новий PIN для ${auth.user.value?.name ?? ''}`" :error="form.errors.value['pin']" :help="`${pinDigits(length)}, які знаєте лише ви`">
      <UiPinInput :id="field.id" v-model="form.values.pin" :length="length" :invalid="field.invalid" :aria-describedby="field.describedBy" autofocus />
    </UiField>
  </UiFormDialog>
</template>
