// vx-bot/NOTE: This worker is for the isolated loopback test site. It caches the public app shell only.
const prefix = 'vx-todos-shell-'
const cacheName =
  prefix + new URL(globalThis.location.href).searchParams.get('build')
globalThis.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      if (!['localhost', '127.0.0.1'].includes(globalThis.location.hostname))
        throw Error('Only the local Todo server may use this worker')
      const response = await fetch('/connected-assets.json', {
        cache: 'no-store'
      })
      if (!response.ok) throw Error('Failed to load the asset list')
      const assets = await response.json()
      if (
        !Array.isArray(assets) ||
        !assets.length ||
        !assets.every(name =>
          /^\/assets\/[\w.-]+\.(?:js|css|woff2|ttf)$/.test(name)
        )
      )
        throw Error('Invalid public assets')
      const cache = await caches.open(cacheName)
      await cache.addAll(['/connected', ...assets])
      await globalThis.skipWaiting()
    })()
  )
})
globalThis.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const stale = (await caches.keys()).filter(
        name => name.startsWith(prefix) && name !== cacheName
      )
      await Promise.all(stale.map(name => caches.delete(name)))
      await globalThis.clients.claim()
    })()
  )
})
globalThis.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== globalThis.location.origin)
    return
  const shell =
    request.mode === 'navigate' &&
    ['/connected', '/connected/'].includes(url.pathname)
  if (!shell && !url.pathname.startsWith('/assets/')) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      if (shell) {
        try {
          return await fetch(request)
        } catch {
          return (await cache.match('/connected')) ?? Response.error()
        }
      }
      return (await cache.match(request)) ?? fetch(request)
    })()
  )
})
