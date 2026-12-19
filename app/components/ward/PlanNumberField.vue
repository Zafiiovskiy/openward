<script setup lang="ts">
/**
 * A size or distance on the plan, in whole centimetres. Typing is free; the value is applied
 * on Enter or leaving the field, and if the plan doesn't allow it the reason shows under the
 * field and the number goes back to what the plan has.
 */
const { label, value, apply, help } = defineProps<{ label: string; value: number; apply: (n: number) => string | null; help?: string }>()
const text = ref(String(value))
const error = ref('')
watch(() => value, (v) => { text.value = String(v) })
function commit() {
  const n = Number(text.value.replace(',', '.').replace(/\s/g, ''))
  if (!text.value.trim() || !Number.isFinite(n)) { error.value = 'Вкажіть число сантиметрів'; return }
  if (Math.round(n) === value) { error.value = ''; text.value = String(value); return }
  const problem = apply(Math.round(n))
  error.value = problem ?? ''
  if (problem) text.value = String(value)
}
</script>

<template>
  <UiField v-slot="f" :label="label" :help="help" :error="error">
    <UiInput :id="f.id" v-model="text" inputmode="numeric" :invalid="f.invalid" :aria-describedby="f.describedBy" class="tabular-nums" @change="commit" @keydown.enter.prevent="commit" @update:model-value="error = ''" />
  </UiField>
</template>
