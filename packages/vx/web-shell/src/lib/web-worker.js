const { cacheName, prefix, files, homes, version, title } = globalThis.vxHome
const shell = '/_shell.html'
const install = async () => {
  // vx-bot/NOTE: Keep credentials, navigation responses and API data out of the cache.
  const options = { credentials: 'omit', cache: 'no-store', redirect: 'error' }
  // vx-bot/NOTE: Firebase clean URLs may redirect /_shell.html. Retry the
  // fixed local alias, never an arbitrary Location supplied by a redirect.
  const initial = await fetch(shell, { ...options, redirect: 'manual' })
  const response =
    initial.type === 'opaqueredirect'
      ? await fetch('/_shell', options)
      : initial
  if (
    !response.ok ||
    !response.headers.get('content-type')?.includes('text/html')
  )
    throw Error('Missing static app shell')
  const html = await response.clone().text()
  const refs = Array.from(
    html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
    match => match[1]
  )
  if (
    !html.includes('name="application-name" content="' + title + '"') ||
    !refs.some(path => path.endsWith('.js')) ||
    !refs.every(path => Object.hasOwn(files, path))
  )
    throw Error('App shell and build differ')
  // vx-bot/NOTE: Opening the cache creates it. Check ownership first so a failed install preserves an earlier copy.
  return storeShell(response, options, await caches.has(cacheName))
}
const storeShell = async (response, options, existing) => {
  const storage = await caches.open(cacheName)
  try {
    await storage.addAll(
      Object.entries(files).map(
        ([url, integrity]) => new Request(url, { ...options, integrity })
      )
    )
    await storage.put(shell, response)
  } catch (error) {
    if (!existing) await caches.delete(cacheName)
    throw error
  }
}
globalThis.addEventListener('install', event => event.waitUntil(install()))

const activate = async () => {
  const previous = (await caches.keys()).filter(
    name =>
      name.startsWith(prefix) &&
      /^[a-f0-9]{64}$/.test(name.slice(prefix.length)) &&
      name !== cacheName
  )
  await Promise.all(previous.map(name => caches.delete(name)))
  await globalThis.clients.claim()
}
globalThis.addEventListener('activate', event => event.waitUntil(activate()))

globalThis.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== globalThis.location.origin ||
    request.headers.has('authorization') ||
    request.headers.has('range')
  )
    return
  const home =
    request.mode === 'navigate' && homes.includes(url.pathname + url.search)
  if (!home && !Object.hasOwn(files, url.pathname)) return
  if (!home && url.search && url.search !== '?vx=' + version) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      if (home) {
        try {
          return await fetch(request)
        } catch {
          return (await cache.match(shell)) ?? Response.error()
        }
      }
      return (await cache.match(url.pathname)) ?? fetch(request)
    })()
  )
})
