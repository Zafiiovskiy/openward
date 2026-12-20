<script setup lang="ts">
import { LIVE_EVENT } from '#shared/types/events'

/**
 * Live updates: listens to GET /api/events while someone is signed in, and when anyone changes
 * something (another station, an agent through MCP) reads the page's data again, once, a moment
 * later, so several changes in a row cost one refresh. Reconnects when the person or the
 * connection changes; the connection plugin catches up after an outage.
 */
const auth = useAuth()
const { state } = useConnection()
let source: EventSource | null = null
let pending: ReturnType<typeof setTimeout> | undefined

function refreshSoon() {
  clearTimeout(pending)
  pending = setTimeout(() => void refreshNuxtData(), 400)
}

function close() {
  source?.close()
  source = null
}

function open() {
  close()
  if (!auth.user.value || auth.user.value.locked || state.value === 'offline') return
  source = new EventSource('/api/events')
  source.addEventListener(LIVE_EVENT, refreshSoon)
  // A broken stream is the first sign the server went away: check the connection at once.
  // One that fails for good (signed out, locked) stops; the watch below opens it again.
  source.onerror = () => {
    void useNuxtApp().$connectionCheck()
    if (source?.readyState === EventSource.CLOSED) close()
  }
}

watch(() => [auth.user.value?.id, auth.user.value?.locked, state.value === 'offline'], open)
onMounted(open)
onBeforeUnmount(() => { close(); clearTimeout(pending) })
</script>

<template>
  <span hidden />
</template>
