<script setup lang="ts">
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
/**
 * A PIN or code drawn as one box split into a cell per digit, like authenticator codes.
 * Underneath is a single real input, so typing, deleting, pasting and screen readers
 * all work as with any text field. Emits `complete` when the last digit is entered.
 */
defineOptions({ inheritAttrs: false })

const model = defineModel<string>({ default: '' })
const { length = DEFAULT_PIN_LENGTH, invalid = false, masked = true, autofocus = false } = defineProps<{
  length?: number
  invalid?: boolean
  masked?: boolean
  autofocus?: boolean
}>()
const emit = defineEmits<{ complete: [value: string] }>()

const input = ref<HTMLInputElement>()
const focused = ref(false)
const active = computed(() => (focused.value ? Math.min(model.value.length, length - 1) : -1))

function onInput(event: Event) {
  const field = event.target as HTMLInputElement
  const digits = field.value.replace(/\D/g, '').slice(0, length)
  field.value = digits
  model.value = digits
  if (digits.length === length) emit('complete', digits)
}

const focus = () => input.value?.focus()
defineExpose({ focus })
onMounted(() => {
  if (autofocus) nextTick(focus)
})
</script>

<template>
  <div class="relative inline-flex">
    <input
      v-bind="$attrs"
      ref="input"
      :value="model"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      :maxlength="length"
      :aria-invalid="invalid || undefined"
      class="absolute inset-0 z-10 w-full cursor-text opacity-0"
      @input="onInput"
      @focus="focused = true"
      @blur="focused = false"
    >
    <div
      aria-hidden="true"
      class="flex overflow-hidden rounded-xl border-2 bg-paper"
      :class="invalid ? 'border-danger' : focused ? 'border-bp' : 'border-line-strong'"
    >
      <span
        v-for="index in length"
        :key="index"
        class="grid h-16 w-15 place-items-center text-[28px] font-semibold tabular-nums"
        :class="[index > 1 && 'border-l border-line-strong', active === index - 1 && 'bg-bp-soft']"
      >
        <template v-if="index <= model.length">{{ masked ? '•' : model[index - 1] }}</template>
        <span v-else-if="active === index - 1" class="h-7 w-0.5 animate-pulse bg-ink" />
      </span>
    </div>
  </div>
</template>
