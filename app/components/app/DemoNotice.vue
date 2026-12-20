<script setup lang="ts">
import { FlaskConical } from 'lucide-vue-next'

/**
 * The public demo says so on every page, sign-in included: the patients are made up, and
 * nobody should type a real patient into a server outside the hospital (NUXT_PUBLIC_DEMO_NOTICE).
 */
const show = Boolean(useRuntimeConfig().public.demoNotice)
</script>

<template>
  <!-- Fixed, so it never moves the page's frame; clicks pass through it. -->
  <div v-if="show" role="note" class="pointer-events-none fixed inset-x-0 bottom-2 z-[60] flex justify-center px-3 print:hidden">
    <p class="flex max-w-xl min-w-0 items-center gap-2 rounded-full bg-mari px-3.5 py-1.5 text-[13px] leading-[18px] font-medium text-on-mari shadow-sheet">
      <FlaskConical :size="16" :stroke-width="1.75" class="shrink-0" aria-hidden="true" />
      <span class="min-w-0">{{ t('demo.notice') }}</span>
    </p>
  </div>
</template>
