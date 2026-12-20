<script setup lang="ts">
import { FlaskConical, X } from 'lucide-vue-next'

/**
 * The public demo says so on every page, sign-in included: the patients are made up, and
 * nobody should type a real patient into a server outside the hospital (NUXT_PUBLIC_DEMO_NOTICE).
 * One short line; a visitor can close it for the rest of their visit (this tab), and it comes
 * back on their next one.
 */
const STORAGE_KEY = 'ow-demo-notice-hidden'
const enabled = Boolean(useRuntimeConfig().public.demoNotice)
/* Decided after mount: the server can't see this tab's storage, so the line never flashes away. */
const show = ref(false)

onMounted(() => {
  if (!enabled) return
  try {
    show.value = sessionStorage.getItem(STORAGE_KEY) !== '1'
  } catch {
    show.value = true
  }
})

function hide() {
  show.value = false
  try {
    sessionStorage.setItem(STORAGE_KEY, '1')
  } catch {
    /* Private mode without storage: hidden until the page reloads. */
  }
}
</script>

<template>
  <!-- Fixed, so it never moves the page's frame; only the pill itself takes clicks. -->
  <div v-if="show" role="note" class="pointer-events-none fixed inset-x-0 bottom-2 z-[60] flex justify-center px-3 print:hidden">
    <p
      class="pointer-events-auto flex max-w-full min-w-0 items-center gap-1.5 rounded-full bg-mari py-0.5 pr-0.5 pl-2.5 text-xs leading-4 font-medium text-on-mari shadow-sheet"
      :title="t('demo.notice')"
    >
      <FlaskConical :size="14" :stroke-width="1.75" class="shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate">{{ t('demo.notice') }}</span>
      <!-- Small to look at, 44px to hit: the ::before reaches past the pill. -->
      <button
        type="button"
        class="relative grid size-6 shrink-0 place-items-center rounded-full before:absolute before:-inset-2.5 before:content-[''] hover:bg-on-mari/10 focus-visible:outline-2 focus-visible:outline-on-mari"
        :aria-label="t('demo.hide')"
        :title="t('demo.hide')"
        @click="hide"
      >
        <X :size="14" :stroke-width="2" aria-hidden="true" />
      </button>
    </p>
  </div>
</template>
