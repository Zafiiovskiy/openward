<script setup lang="ts">
/**
 * A person as a circle: their photo, or their initials when they have none (or it fails to load).
 * Decorative next to their name; give `label` when it stands alone.
 */
const { name, src = null, size = 'md', label } = defineProps<{ name: string; src?: string | null; size?: 'sm' | 'md' | 'lg' | 'xl'; label?: string }>()
const failed = ref(false)
watch(() => src, () => (failed.value = false))
const box = computed(() => ({
  sm: 'size-9 text-[13px]',
  md: 'size-10 text-sm',
  lg: 'size-[42px] text-[15px]',
  xl: 'size-28 text-[34px]',
})[size])
</script>

<template>
  <span :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : 'true'" class="grid shrink-0 place-items-center overflow-hidden rounded-full bg-bp-soft font-semibold text-bp" :class="box">
    <img v-if="src && !failed" :src="src" alt="" class="size-full object-cover" draggable="false" @error="failed = true">
    <template v-else>{{ initials(name) }}</template>
  </span>
</template>
