const absolute = (file) => new URL(file, self.registration.scope).href
const files = new Set(ASSETS.map(absolute))
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(CORE.map(absolute))))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('orbit-') && name !== VERSION) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url =
    req.mode === 'navigate' && new URL(req.url).pathname === new URL(self.registration.scope).pathname
      ? absolute('index.html')
      : req.url
  if (!files.has(url)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION)
      const hit = await cache.match(url)
      if (hit) return hit
      const response = await fetch(url)
      // A full device cache should not prevent a successful online load.
      if (response.ok) await cache.put(url, response.clone()).catch(() => {})
      return response
    })(),
  )
})
