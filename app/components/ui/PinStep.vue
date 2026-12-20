<script setup lang="ts">
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
/**
 * The one way to ask for a PIN: who is signing (avatar, name, a line under it), the code
 * cells, then either the error or the hint. Submits itself on the last digit. Used to switch
 * user, at the station sign-in and in UiSignDialog; reuse it for any future signature.
 */
const pin = defineModel<string>({ default: '' })
const { name, avatar = null, detail, error, hint, length = DEFAULT_PIN_LENGTH } = defineProps<{
  name: string
  avatar?: string | null
  /** Digits in this person's PIN (their `pinLength`), 4 or 6. */
  length?: number
  detail?: string
  error?: string
  hint?: string
}>()
const emit = defineEmits<{ complete: [pin: string] }>()
const id = useId()
const note = computed(() => hint ?? t('app.ui.pinStep.hint', { digits: pinDigits(length) }))
const input = ref<{ focus: () => void }>()
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="flex flex-col items-center gap-5 py-1">
    <div class="flex min-w-0 items-center gap-3 self-stretch rounded-xl bg-sheet px-3.5 py-3">
      <UiAvatar :name="name" :src="avatar" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate font-semibold" :title="name">{{ displayName(name) }}</span>
        <span v-if="detail" class="truncate text-[13px] leading-[18px] text-muted">{{ detail }}</span>
      </span>
      <slot name="person-action" />
    </div>
    <label :for="id" class="sr-only">{{ t('app.ui.pinStep.label', { name }) }}</label>
    <UiPinInput
      :id="id"
      ref="input"
      v-model="pin"
      :length="length"
      :invalid="Boolean(error)"
      :aria-describedby="`${id}-note`"
      autofocus
      @complete="(value) => emit('complete', value)"
    />
    <p :id="`${id}-note`" :role="error ? 'alert' : undefined" class="text-center text-[15px]" :class="error ? 'font-medium text-danger' : 'text-muted'">
      {{ error || note }}
    </p>
  </div>
</template>
