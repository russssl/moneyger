/* eslint-disable */
// @ts-nocheck: runs as a service worker, outside the app's type settings
// Keeps the built files on the device so the app opens quickly.
// Only /assets/ is cached: those names change with their content. Pages and data always come from the server.
const CACHE = "assets-v1"

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith("/assets/")) return

  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const saved = await cache.match(event.request)
    if (saved) return saved
    const response = await fetch(event.request)
    if (response.ok) {
      await cache.put(event.request, response.clone())
      // Drop the oldest files left over from earlier releases
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, -80).map((key) => cache.delete(key)))
    }
    return response
  }))
})
