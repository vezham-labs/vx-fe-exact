const name = 'vx.todos.exact3'
const table = 'snapshots'
const access = async (key, change) => {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(table)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(table, change ? 'readwrite' : 'readonly')
      const store = tx.objectStore(table)
      const request = store.get(key)
      let result
      request.onsuccess = () => {
        const value = request.result ?? ''
        result = change ? value === change.previous : value
        if (change && result) store.put(change.next, key)
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export const lookup = async ({ key }) => access(key)
export const commit = async args => access(args.key, args)
export const stamp = async () =>
  JSON.stringify({ id: crypto.randomUUID(), date: new Date().toISOString() })
export const exchange = async ({ path, body }) => {
  if (
    body ? path !== '/api/mutations' : !/^\/api\/changes\?after=\d+$/.test(path)
  )
    throw new Error('Invalid API path')
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    body: body || undefined,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  })
  return JSON.stringify({
    status: response.status,
    text: response.ok || response.status === 409 ? await response.text() : ''
  })
}
