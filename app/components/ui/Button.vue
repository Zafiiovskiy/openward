<script setup lang="ts">
/** Every button; with `to` it is a link that looks the same. `primary` for the one main action, `danger` for destructive ones. */
type Variant = 'primary' | 'default' | 'quiet' | 'danger'
const { variant = 'default', size = 'md', type = 'button', to } = defineProps<{
  variant?: Variant
  size?: 'md' | 'sm'
  type?: 'button' | 'submit'
  to?: string
}>()

const VARIANT: Record<Variant, string> = {
  primary: 'bg-bp text-on-bp hover:bg-bp-deep',
  default: 'border border-line-strong bg-paper text-ink hover:border-ink',
  quiet: 'text-bp hover:bg-bp-soft',
  danger: 'border border-danger bg-paper text-danger hover:bg-danger-soft',
}
const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap no-underline disabled:opacity-45',
  size === 'md' ? 'h-12 px-5 text-[17px]' : 'h-10 px-3.5 text-[15px]',
  VARIANT[variant],
])
</script>

<template>
  <NuxtLink v-if="to" :to="to" :class="classes"><slot /></NuxtLink>
  <button v-else :type="type" :class="classes"><slot /></button>
</template>
