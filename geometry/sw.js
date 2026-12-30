// Geometry Lab service worker: offline after first load.
// Engine files are cached when present; missing files are ignored so the UI
// shell still installs and works in local-measurement mode.
const cacheName = 'geom-lab-v1'
const scope = self.registration.scope
const known = [
  './', './index.html', './app.css', './app.js', './canvas.js', './storage.js',
  './mark.svg', './app.webmanifest',
  './engine.js', './worker.js', './engine.bundle.txt'
]
const core = known.map(path => new URL(path, scope).href)

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await Promise.allSettled(core.map(url =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => null)))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys
      .filter(key => key.startsWith('geom-lab-') && key !== cacheName)
      .map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const scopePath = new URL(scope).pathname
  if (!url.pathname.startsWith(scopePath)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    const hit = await cache.match(request, { ignoreSearch: true })
    if (hit) return hit
    try {
      const response = await fetch(request)
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {})
      }
      return response
    } catch {
      if (request.mode === 'navigate') {
        const fallback = await cache.match(new URL('./index.html', scope).href)
        if (fallback) return fallback
      }
      return Response.error()
    }
  })())
})
