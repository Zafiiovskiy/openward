<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import type { RouteLocationRaw } from 'vue-router'

/**
 * Header and body of every page inside the page card: title on the left, tools on the right.
 * A record's own page adds `back` (the list it came from) and a line under the title.
 */
const { printHeader = true } = defineProps<{
  title: string
  back?: { to: RouteLocationRaw; label: string }
  /** A page with its own printed header (the journal) leaves this one off paper. */
  printHeader?: boolean
}>()
</script>

<template>
  <div class="flex flex-col">
    <header class="flex flex-wrap items-center gap-4 px-4 py-5 sm:px-7" :class="!printHeader && 'print:hidden'">
      <div class="mr-auto flex min-w-0 flex-col gap-1">
        <NuxtLink v-if="back" :to="back.to" class="inline-flex min-h-8 w-fit items-center gap-1.5 print:hidden text-[15px] font-medium text-muted no-underline hover:text-ink">
          <ArrowLeft :size="16" :stroke-width="1.75" aria-hidden="true" />{{ back.label }}
        </NuxtLink>
        <h1 class="text-[28px] leading-9 font-semibold break-words sm:text-[32px] sm:leading-10">{{ title }}</h1>
        <div v-if="$slots['subtitle']" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted"><slot name="subtitle" /></div>
      </div>
      <slot name="actions" />
    </header>
    <div class="px-4 pt-2 pb-10 sm:px-7"><slot /></div>
  </div>
</template>
