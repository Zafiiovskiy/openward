<script setup lang="ts">
/**
 * Keeps the shared station safe when it's left alone. After the ward's lock time without a
 * click, key or touch, the session locks (on the server too, so a reload doesn't open it) and
 * the page is covered by the switch-user dialog: a PIN continues. Activity is reported at most
 * once a minute, which also keeps the server's idle clock in step. Also asks for a new PIN
 * when the ward has changed the PIN length.
 */
const auth = useAuth()
const locked = computed(() => Boolean(auth.user.value?.locked))
let lastActivity = Date.now()
let lastReport = Date.now()
let timer: ReturnType<typeof setInterval> | undefined

const lockAfter = () => auth.security.value.lockAfterMinutes * 60_000
async function lockNow() {
  if (!auth.user.value || locked.value) return
  await $fetch('/api/auth/lock', { method: 'POST' }).catch(() => {})
  await auth.refresh()
}
function activity() {
  const idle = Date.now() - lastActivity
  lastActivity = Date.now()
  if (!auth.user.value || locked.value) return
  if (lockAfter() && idle > lockAfter()) { void lockNow(); return }
  if (Date.now() - lastReport > 60_000) { lastReport = Date.now(); void auth.refresh() }
}
function check() {
  if (lockAfter() && Date.now() - lastActivity > lockAfter()) void lockNow()
}
const onVisible = () => { if (document.visibilityState === 'visible' && auth.user.value) void auth.refresh() }
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

onMounted(() => {
  for (const e of EVENTS) window.addEventListener(e, activity, { passive: true, capture: true })
  document.addEventListener('visibilitychange', onVisible)
  timer = setInterval(check, 15_000)
})
onBeforeUnmount(() => {
  for (const e of EVENTS) window.removeEventListener(e, activity, { capture: true })
  document.removeEventListener('visibilitychange', onVisible)
  clearInterval(timer)
})
</script>

<template>
  <AppSwitchUser v-if="locked" :open="true" locked />
  <AppNewPin v-else-if="auth.user.value?.pinOutdated && !auth.user.value.via" />
</template>
