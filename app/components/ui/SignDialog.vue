<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { ROLE_LABEL, type Role } from '#shared/permissions'
import type { DialogSize } from '~/utils/dialog'

/**
 * Anything signed with a PIN (write-off, delivery, recount, correction): the same dialog,
 * first the details form, then UiPinStep. "Назад" bottom left on the PIN step; Cancel and the
 * step's primary action bottom right. The form error sits on top of the details; a wrong PIN
 * shows under the cells, which clear and take focus again.
 */
const open = defineModel<boolean>('open', { required: true })
const step = defineModel<'details' | 'sign' | 'witness'>('step', { required: true })
const { size = 'md', pinError, formError, pending = false, witness = false, witnessError } = defineProps<{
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
  /** Controlled drugs: after the signer, a second person witnesses with their own PIN. */
  witness?: boolean
  witnessError?: string
}>()
const emit = defineEmits<{ next: []; sign: [pin: string, witness: { witnessId: string; witnessPin: string } | null] }>()
const auth = useAuth()
const pin = ref('')
const signerPin = ref('')
const witnessPin = ref('')
const witnessId = ref<string | null>(null)
const pinStep = ref<{ focus: () => void }>()
const witnessStep = ref<{ focus: () => void }>()
const formId = useId()
const people = ref<{ id: string; name: string; role: Role }[]>([])
const chosen = computed(() => people.value.find((p) => p.id === witnessId.value))

watch(step, async (s) => {
  if (s !== 'witness') pin.value = ''
  if (s === 'details') { signerPin.value = ''; witnessId.value = null; witnessPin.value = '' }
  if (s === 'witness' && !people.value.length) {
    const all = await $fetch<{ id: string; name: string; role: Role }[]>('/api/auth/station-users').catch(() => [])
    people.value = all.filter((p) => p.id !== auth.user.value?.id && p.role !== 'doctor')
  }
})
watch(() => pinError, (e) => { if (e) { pin.value = ''; nextTick(() => pinStep.value?.focus()) } })
watch(() => witnessError, (e) => { if (e) { witnessPin.value = ''; nextTick(() => witnessStep.value?.focus()) } })
const sign = () => {
  if (pending || pin.value.length !== 4) return
  if (!witness) { emit('sign', pin.value, null); return }
  signerPin.value = pin.value
  step.value = 'witness'
}
const signWitness = () => {
  if (pending || !witnessId.value || witnessPin.value.length !== 4) return
  emit('sign', signerPin.value, { witnessId: witnessId.value, witnessPin: witnessPin.value })
}
const back = () => {
  if (step.value === 'witness' && witnessId.value) { witnessId.value = null; witnessPin.value = ''; return }
  step.value = step.value === 'witness' ? 'sign' : 'details'
}
</script>

<template>
  <UiDialog v-model:open="open" :title="step === 'witness' ? 'Підпис свідка' : step === 'sign' ? (signTitle ?? 'Підпишіть') : title" :description="step === 'details' ? description : undefined" :size="size">
    <template v-if="step === 'details' && $slots['header-actions']" #header-actions><slot name="header-actions" /></template>
    <form v-if="step === 'details'" :id="formId" class="flex flex-col gap-5" novalidate @submit.prevent="emit('next')">
      <UiAlert v-if="formError">{{ formError }}</UiAlert>
      <slot />
    </form>
    <template v-else-if="step === 'witness'">
      <div v-if="!chosen" class="flex flex-col gap-3">
        <p class="text-[15px] text-muted">Наркотичний препарат: списання підписує ще одна людина, яка бачила введення.</p>
        <UiCardGrid min="200px" role="radiogroup" aria-label="Свідок">
          <UiOptionCard v-for="p in people" :key="p.id" role="radio" :aria-checked="false" :title="displayName(p.name)" :subtitle="ROLE_LABEL[p.role]" :avatar="initials(p.name)" @click="witnessId = p.id" />
        </UiCardGrid>
        <p v-if="!people.length" class="text-muted">Немає інших людей з PIN, які можуть бути свідком.</p>
        <p v-if="witnessError" role="alert" class="text-sm font-medium text-danger">{{ witnessError }}</p>
      </div>
      <UiPinStep
        v-else
        ref="witnessStep"
        v-model="witnessPin"
        :name="chosen.name"
        :detail="`Свідок: ${signDetail}`"
        :error="witnessError"
        hint="PIN свідка. Збережеться після останньої цифри."
        @complete="signWitness"
      />
    </template>
    <UiPinStep
      v-else
      ref="pinStep"
      v-model="pin"
      :name="signer"
      :detail="signDetail"
      :error="pinError"
      :hint="signHint ?? 'Ваш PIN — це підпис. Збережеться після останньої цифри.'"
      @complete="sign"
    />
    <template #footer>
      <UiButton v-if="step !== 'details'" variant="quiet" size="sm" class="mr-auto h-11" @click="back">
        <ArrowLeft :size="18" :stroke-width="1.75" aria-hidden="true" />Назад
      </UiButton>
      <UiButton size="sm" class="h-11" @click="open = false">Скасувати</UiButton>
      <UiButton v-if="step === 'details'" type="submit" :form="formId" variant="primary" size="sm" class="h-11" :disabled="submitDisabled">{{ submitLabel }}</UiButton>
      <UiButton v-else-if="step === 'sign'" variant="primary" size="sm" class="h-11" :disabled="pending || pin.length < 4" @click="sign">{{ witness ? 'Далі: свідок' : 'Підписати' }}</UiButton>
      <UiButton v-else variant="primary" size="sm" class="h-11" :disabled="pending || !chosen || witnessPin.length < 4" @click="signWitness">Підписати</UiButton>
    </template>
  </UiDialog>
</template>
