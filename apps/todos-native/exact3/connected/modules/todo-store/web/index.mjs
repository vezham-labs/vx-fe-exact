const name = 'vx.todos.exact3'
const table = 'snapshots'
const access = async (key, change, valid) => {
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
      // vx-bot/NOTE: An absent key is a new workspace. A stored empty or null value must never be overwritten as one.
      const request = store.openCursor(key)
      let result
      request.onsuccess = () => {
        if (!valid()) {
          tx.abort()
          return
        }
        const cursor = request.result
        if (
          cursor &&
          (typeof cursor.value !== 'string' ||
            !cursor.value.length ||
            !cursor.value.isWellFormed())
        ) {
          tx.abort()
          return
        }
        const value = cursor ? cursor.value : ''
        result = change ? value === change.previous : value
        if (change && result) store.put(change.next, key)
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () =>
        reject(tx.error ?? new Error('Invalid or unavailable Todo snapshot'))
    })
  } finally {
    db.close()
  }
}
const route = '/__vx/todos/session'
const send = async (path, body, ticket) =>
  fetch(path, {
    method: body ? 'POST' : 'GET',
    body: body || undefined,
    headers: {
      'x-vx-lab': 'todos',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(ticket ? { Authorization: 'Bearer ' + ticket } : {})
    },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000)
  })

// vx-bot/NOTE: Bind one ticket to one runtime. Only the public identity and a fresh generation reach Contract.
export const implementation = () => {
  const demo = location.pathname === '/reference'
  let lease
  const current = () => {
    if (demo)
      return {
        epoch: 'demo',
        accountId: 'tester',
        workspaceId: 'disposable',
        lifetime: 0
      }
    if (!lease) return
    const { epoch, accountId, workspaceId, until } = lease
    const lifetime = until - Date.now()
    if (lifetime > 0) return { epoch, accountId, workspaceId, lifetime }
    lease = undefined
  }
  const matches = (epoch, key) => {
    const p = current()
    return (
      !!p &&
      p.epoch === epoch &&
      key === JSON.stringify([p.accountId, p.workspaceId])
    )
  }
  const check = async (args, change) => {
    const valid = () => matches(args.epoch, args.key)
    if (!valid()) throw new Error('Session ended')
    const result = await access(args.key, change, valid)
    if (!valid()) throw new Error('Session ended')
    return result
  }
  return {
    profile: async () => JSON.stringify(current() ?? null),
    enter: async ({ account, workspace }) => {
      if (demo || current()) throw new Error('Session already open')
      const issued = Date.now()
      const response = await send(
        route,
        JSON.stringify({ accountId: account, workspaceId: workspace })
      )
      if (response.status !== 200) throw new Error('Sign in failed')
      const { ticket, ttlMs, accountId, workspaceId } = await response.json()
      if (
        accountId !== account ||
        workspaceId !== workspace ||
        typeof ticket !== 'string' ||
        !/^[0-9a-f]{64}$/.test(ticket) ||
        !Number.isSafeInteger(ttlMs) ||
        ttlMs < 1 ||
        ttlMs > 900000 ||
        issued + ttlMs <= Date.now() ||
        current()
      )
        throw new Error('Invalid session')
      const epoch = crypto.randomUUID()
      lease = { epoch, accountId, workspaceId, ticket, until: issued + ttlMs }
      return epoch
    },
    leave: async ({ epoch }) => {
      if (!lease || lease.epoch !== epoch) return false
      const { ticket } = lease
      lease = undefined
      try {
        const response = await send(route + '/end', '{}', ticket)
        return response.status === 204
      } catch {
        return false
      }
    },
    stamp: async ({ epoch }) => {
      if (current()?.epoch !== epoch) throw new Error('Session ended')
      return JSON.stringify({
        id: crypto.randomUUID(),
        date: new Date().toISOString()
      })
    },
    lookup: args => check(args),
    commit: args => check(args, args),
    exchange: async ({ path, body, epoch }) => {
      const p = current()
      if (!p || epoch !== p.epoch) throw new Error('Session ended')
      const base = demo ? '/api' : '/api/v1/workspaces/' + p.workspaceId
      if (
        body
          ? path !== base + '/mutations'
          : !path.startsWith(base + '/changes?after=') ||
            !/^\d+$/.test(path.slice((base + '/changes?after=').length))
      )
        throw new Error('Invalid API path')
      const response = await send(path, body, lease?.ticket)
      const text =
        response.ok || response.status === 409 ? await response.text() : ''
      if (current()?.epoch !== epoch) throw new Error('Session ended')
      return JSON.stringify({ status: response.status, text })
    }
  }
}
