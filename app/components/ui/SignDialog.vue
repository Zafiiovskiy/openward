<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { DialogSize } from '~/utils/dialog'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'

/**
 * Anything signed with a PIN (write-off, delivery, recount, correction): the same dialog,
 * first the details form, then UiPinStep. "Назад" bottom left on the PIN step; Cancel and the
 * step's primary action bottom right. The form error sits on top of the details; a wrong PIN
 * shows under the cells, which clear and take focus again.
 */
const open = defineModel<boolean>('open', { required: true })
const step = defineModel<'details' | 'sign'>('step', { required: true })
const { size = 'md', pinError, formError, pending = false } = defineProps<{
  title: string
  description?: string
  signTitle?: string
  size?: DialogSize
  /** The details step's button, worded as the action: "Отримати 10 флаконів". */
  submitLabel: string
  submitDisabled?: boolean
  /** Who signs and what, shown above the cells. */
  signer: string
  signDetail: string
  signHint?: string
  pinError?: string
  formError?: string
  pending?: boolean
}>()
const emit = defineEmits<{ next: []; sign: [pin: string] }>()
const auth = useAuth()
const length = computed(() => auth.user.value?.pinLength ?? DEFAULT_PIN_LENGTH)
const pin = ref('')
const pinStep = ref<{ focus: () => void }>()
const formId = useId()

watch(step, () => { pin.value = '' })
watch(() => pinError, (e) => { if (e) { pin.value = ''; nextTick(() => pinStep.value?.focus()) } })
const sign = () => { if (!pending && pin.value.length === length.value) emit('sign', pin.value) }
</script>

<template>
  <UiDialog v-model:open="open" :title="step === 'sign' ? (signTitle ?? t('app.ui.sign.title')) : title" :description="step === 'sign' ? undefined : description" :size="size">
    <template v-if="step === 'details' && $slots['header-actions']" #header-actions><slot name="header-actions" /></template>
    <form v-if="step === 'details'" :id="formId" class="flex flex-col gap-5" novalidate @submit.prevent="emit('next')">
      <UiAlert v-if="formError">{{ formError }}</UiAlert>
      <slot />
    </form>
    <UiPinStep
      v-else
      ref="pinStep"
      v-model="pin"
      :name="signer"
      :avatar="auth.user.value?.avatar ?? null"
      :detail="signDetail"
      :length="length"
      :error="pinError"
      :hint="signHint ?? t('app.ui.sign.hint')"
      @complete="sign"
    />
    <template #footer>
      <UiButton v-if="step === 'sign'" variant="quiet" size="sm" class="mr-auto h-11" @click="step = 'details'">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />{{ t('common.back') }}
      </UiButton>
      <UiButton size="sm" class="h-11" @click="open = false">{{ t('common.cancel') }}</UiButton>
      <UiButton v-if="step === 'details'" type="submit" :form="formId" variant="primary" size="sm" class="h-11" :disabled="submitDisabled">{{ submitLabel }}</UiButton>
      <UiButton v-else variant="primary" size="sm" class="h-11" :disabled="pending || pin.length < length" @click="sign">{{ t('app.ui.sign.submit') }}</UiButton>
    </template>
  </UiDialog>
</template>
