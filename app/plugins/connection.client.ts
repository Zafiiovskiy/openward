import { safeNext } from '#shared/routes'

/**
 * Keeps track of the connection to the server and keeps the app usable when it drops:
 * - asks /api/health every 30 s, every 3 s while the server is out of reach, and at once when
 *   the computer says it is back on the network or a request gets no answer at all;
 * - when the server comes back: a short "restored" moment, the signed-in person and the page's
 *   data are read again, and anyone waiting on the sign-in page carries on;
 * - outside development, registers the service worker that keeps the app itself (never any
 *   data) so the sign-in page still opens, and says why, when the server can't be reached.
 */
export default defineNuxtPlugin(() => {
  const { state } = useConnection()
  let timer: ReturnType<typeof setTimeout> | undefined
  let checking: Promise<boolean> | null = null

  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void check(), state.value === 'offline' ? 3_000 : 30_000)
  }

  async function reachable(): Promise<boolean> {
    try {
      const response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4_000) })
      return response.ok
    } catch {
      return false
    }
  }

  async function check(): Promise<boolean> {
    checking ??= reachable().finally(() => { checking = null })
    const ok = await checking
    if (!ok) state.value = 'offline'
    else if (state.value === 'offline') {
      state.value = 'restored'
      setTimeout(() => { if (state.value === 'restored') state.value = 'online' }, 2_600)
      await reconnected()
    }
    schedule()
    return ok
  }

  async function reconnected() {
    const auth = useAuth()
    await auth.refresh().catch(() => {})
    window.dispatchEvent(new Event('openward:reconnected'))
    const route = useRoute()
    if (auth.user.value && route.meta.public) await navigateTo(safeNext(route.query['next']))
    else await refreshNuxtData()
  }

  // A request that got no answer at all (not an error from the server) means the connection dropped.
  globalThis.$fetch = $fetch.create({ onRequestError: () => void check() })
  window.addEventListener('online', () => void check())
  window.addEventListener('offline', () => { state.value = 'offline'; schedule() })
  // Check once as the app opens: it may have opened from the service worker's copy, with no server.
  void check()

  if (!import.meta.dev && 'serviceWorker' in navigator && window.isSecureContext) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  }

  return { provide: { connectionCheck: check } }
})
