<script setup lang="ts">
/** A yes/no choice with its words next to it; the whole line is the 44px target. */
const model = defineModel<boolean>({ required: true })
defineProps<{ label: string; help?: string }>()
const id = useId()
</script>

<template>
  <div class="flex flex-col gap-0.5">
    <label :for="id" class="flex min-h-11 cursor-pointer items-center gap-3 text-base">
      <input :id="id" v-model="model" type="checkbox" class="size-5 shrink-0 accent-[var(--ballpoint)]" :aria-describedby="help ? `${id}-help` : undefined">
      {{ label }}
    </label>
    <p v-if="help" :id="`${id}-help`" class="pl-8 text-[13px] leading-[18px] text-muted">{{ help }}</p>
  </div>
</template>
