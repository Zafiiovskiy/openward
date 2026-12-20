/*
 * OpenWard's service worker: keeps the app itself, never any data, so that a ward computer
 * that has lost the hospital network still opens OpenWard and says so, instead of the
 * browser's "can't reach this page".
 *
 * - /api/*: always the network, never stored (patients' data stays on the server).
 * - Pages: the network first; without it, the last copy of the app's page.
 * - /_nuxt/*: built files, named by their content, so a stored copy is always right.
 * Each release gets new file names; files no page uses any more are dropped on activation.
 */
const SHELL = 'openward-shell-v1'
const ASSETS = 'openward-assets-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.add(new Request('/', { cache: 'reload' }))).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/mcp') return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request)
      .then((response) => {
        if (response.ok) { const copy = response.clone(); void caches.open(SHELL).then((c) => c.put('/', copy)) }
        return response
      })
      .catch(() => caches.open(SHELL).then((c) => c.match('/')).then((r) => r ?? Response.error())))
    return
  }

  if (url.pathname.startsWith('/_nuxt/') || url.pathname === '/favicon.svg') {
    event.respondWith(caches.open(ASSETS).then(async (cache) => {
      const hit = await cache.match(request)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) void cache.put(request, response.clone())
      return response
    }))
  }
})
