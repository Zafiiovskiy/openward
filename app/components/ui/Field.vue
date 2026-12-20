<script setup lang="ts">
/**
 * Label, control, help, warning and error in the design system's order. Every field in
 * OpenWard uses this, so problems always appear in the same place: under the field. The control comes from
 * the default slot, which receives the id and aria attributes to put on it.
 */
const { label, error, help, warning, optional = false } = defineProps<{ label: string; error?: string; help?: string; warning?: string; optional?: boolean }>()
const id = useId()
const describedBy = computed(() => [error && `${id}-error`, warning && `${id}-warning`, help && `${id}-help`].filter(Boolean).join(' ') || undefined)
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="flex items-baseline gap-2 text-sm leading-[18px] font-medium">
      {{ label }}
      <span v-if="optional" class="font-normal text-muted">{{ t('app.ui.field.optional') }}</span>
    </label>
    <slot :id="id" :invalid="Boolean(error)" :described-by="describedBy" />
    <p v-if="help" :id="`${id}-help`" class="text-[13px] leading-[18px] text-muted">{{ help }}</p>
    <p v-if="warning" :id="`${id}-warning`" class="text-sm leading-5 font-medium text-mari-ink">{{ warning }}</p>
    <p v-if="error" :id="`${id}-error`" class="text-sm leading-5 font-medium text-danger">{{ error }}</p>
  </div>
</template>
