<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { changePinInput } from '#shared/schemas/auth'

/**
 * The ward moved to PINs of another length (Settings › Безпека): asks the person signed in to
 * choose a new PIN. Someone who has a PIN types it first (so an open session can't change it),
 * then the new one. "Пізніше" closes it until the next sign-in or switch; the old PIN still works.
 */
const auth = useAuth()
const toast = useToast()
const open = ref(true)
const length = computed(() => auth.security.value.pinLength)
const hasPin = computed(() => Boolean(auth.user.value?.hasPin))
const ownLength = computed(() => auth.user.value?.pinLength ?? length.value)
const step = ref<'current' | 'new'>(hasPin.value ? 'current' : 'new')
/** A wrong current PIN, shown on its own step after the code cells are cleared. */
const currentError = ref('')
const currentStep = ref<{ focus: () => void }>()

const blank = () => ({ pin: '', currentPin: hasPin.value ? '' : undefined })
const form = useForm(changePinInput, blank(), async (data) => {
  const reply = await $fetch('/api/auth/pin', { method: 'POST', body: data })
  toast.success(reply.message)
  open.value = false
  await auth.refresh()
})

function next() {
  if ((form.values.currentPin ?? '').length !== ownLength.value) return
  currentError.value = ''
  step.value = 'new'
}
async function submit() {
  if (step.value === 'current') return next()
  if (await form.submit()) return
  const wrong = form.errors.value['currentPin']
  if (!wrong) return
  currentError.value = wrong
  form.values.pin = ''
  form.values.currentPin = ''
  step.value = 'current'
  nextTick(() => currentStep.value?.focus())
}
function back() {
  step.value = 'current'
  form.values.pin = ''
}
watch(() => auth.user.value?.id, () => {
  open.value = true
  form.reset(blank())
  currentError.value = ''
  step.value = hasPin.value ? 'current' : 'new'
})
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="t('app.newPin.title')"
    :description="t('app.newPin.description', { count: length })"
    size="sm"
    :submit-label="step === 'current' ? t('common.next') : t('app.newPin.submit')"
    :cancel-label="t('app.newPin.later')"
    :pending="form.pending.value"
    :error="form.formError.value"
    @submit="submit"
  >
    <UiPinStep
      v-if="step === 'current' && auth.user.value"
      ref="currentStep"
      v-model="form.values.currentPin"
      :name="auth.user.value.name"
      :avatar="auth.user.value.avatar"
      :length="ownLength"
      :error="currentError"
      :hint="t('app.newPin.currentHint', { digits: pinDigits(ownLength) })"
      @complete="next"
    />
    <UiField v-else v-slot="field" :label="t('app.newPin.label', { name: auth.user.value?.name ?? '' })" :error="form.errors.value['pin']" :help="t('app.account.pinOnlyYou', { digits: pinDigits(length) })">
      <UiPinInput :id="field.id" v-model="form.values.pin" :length="length" :invalid="field.invalid" :aria-describedby="field.describedBy" autofocus />
    </UiField>
    <template v-if="step === 'new' && hasPin" #footer-start>
      <UiButton variant="quiet" size="sm" class="mr-auto h-11" @click="back">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('common.back') }}
      </UiButton>
    </template>
  </UiFormDialog>
</template>
