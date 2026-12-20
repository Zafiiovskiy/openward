<script setup lang="ts">
import { WifiOff } from 'lucide-vue-next'

/**
 * The connection to the server, on every page including sign-in: a strip at the top while the
 * server can't be reached (what it means, and that nothing is saved meanwhile), then a short
 * "restored" with a check that draws itself, and it goes. Announced to screen readers.
 */
const { state } = useConnection()
</script>

<template>
  <Transition name="conn" mode="out-in">
    <div
      v-if="state !== 'online'"
      :key="state"
      role="status"
      aria-live="polite"
      class="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-3 print:hidden"
    >
      <div
        class="pointer-events-auto flex max-w-xl min-w-0 items-start gap-3 rounded-2xl px-4 py-3 shadow-sheet"
        :class="state === 'offline' ? 'bg-danger-soft text-danger' : 'bg-bp-soft text-ink'"
      >
        <WifiOff v-if="state === 'offline'" :size="22" :stroke-width="1.75" class="mt-0.5 shrink-0" aria-hidden="true" />
        <svg v-else class="conn-check mt-0.5 size-[22px] shrink-0 text-bp" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle class="conn-ring" cx="12" cy="12" r="10" />
          <path class="conn-tick" d="m7.5 12.5 3 3 6-6.5" />
        </svg>
        <div class="flex min-w-0 flex-col">
          <p class="font-semibold">{{ state === 'offline' ? t('connection.offline') : t('connection.restored') }}</p>
          <template v-if="state === 'offline'">
            <p class="text-[15px] leading-5">{{ t('connection.offlineHint') }}</p>
            <p class="conn-retry mt-1 text-[13px] leading-[18px] opacity-80">{{ t('connection.retrying') }}</p>
          </template>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.conn-enter-active, .conn-leave-active { transition: opacity 220ms ease, transform 220ms ease; }
.conn-enter-from, .conn-leave-to { opacity: 0; transform: translateY(-12px); }

/* The check draws itself: first the ring, then the tick. */
.conn-ring { stroke-dasharray: 63; stroke-dashoffset: 63; animation: conn-draw 420ms ease-out forwards; }
.conn-tick { stroke-dasharray: 16; stroke-dashoffset: 16; animation: conn-draw 260ms 360ms ease-out forwards; }
@keyframes conn-draw { to { stroke-dashoffset: 0; } }

/* "Trying again" breathes, so the strip doesn't look frozen. */
.conn-retry { animation: conn-breathe 1.6s ease-in-out infinite; }
@keyframes conn-breathe { 50% { opacity: 0.45; } }

@media (prefers-reduced-motion: reduce) {
  .conn-enter-active, .conn-leave-active { transition: opacity 120ms linear; }
  .conn-enter-from, .conn-leave-to { transform: none; }
  .conn-ring, .conn-tick { animation: none; stroke-dashoffset: 0; }
  .conn-retry { animation: none; }
}
</style>
