import { type NoteHost, notePath, scopeKey } from '@vx/crm/connected'

// vx-bot/NOTE: Each CAS decision lives inside one IndexedDB transaction, even across tabs.
// The browser cookie and Exact-Login generation never enter the record.
const access = (
  key: string,
  active: () => boolean,
  update?: { before: string; after: string }
) =>
  new Promise<string>((resolve, reject) => {
    const op = indexedDB.open('vx.crm.pending', 1)
    op.onupgradeneeded = () => op.result.createObjectStore('notes')
    op.onerror = () => reject(Error('storage'))
    op.onblocked = () => reject(Error('storage'))
    op.onsuccess = () => {
      const db = op.result
      const tx = db.transaction('notes', update ? 'readwrite' : 'readonly')
      db.close()
      const notes = tx.objectStore('notes')
      let result = ''
      tx.onabort = () => reject(Error('storage'))
      tx.oncomplete = () => resolve(result)
      const get = notes.get(key)
      get.onsuccess = () => {
        if (
          !active() ||
          (get.result !== undefined && typeof get.result !== 'string')
        ) {
          tx.abort()
          return
        }
        result = get.result ?? ''
        if (update) {
          if (result === update.before) {
            notes.put(update.after, key)
            result = 'ok'
          } else result = ''
        }
      }
    }
  })
export const browserSession = async (
  signal: AbortSignal,
  workspace: string,
  contact: number,
  onSessionChange: () => void
) => {
  // vx-bot/NOTE: Subscribe before the first read so a logout also cancels a pending open.
  const changes = new BroadcastChannel('vx.crm.account')
  changes.onmessage = event => {
    if (event.data === 'changed' && !signal.aborted) onSessionChange()
  }
  signal.addEventListener('abort', () => changes.close(), { once: true })
  const start = Date.now()
  const request = async (
    path: string,
    headers: Record<string, string> = {},
    body?: string
  ) => {
    const r = await fetch(path, {
      cache: 'no-store',
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...headers,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
    })
    if (r.headers.get('Cache-Control') !== 'no-store') throw Error('access')
    return r
  }
  const profile = await request('/auth/session')
  const header = 'Exact-Login',
    generation = profile.headers.get(header)
  const { state, subject } = await profile.json()
  const ttl = Number(profile.headers.get('Vx-Session-Remaining-Ms'))
  const signed = state === 'signed-in'
  if (
    !profile.ok ||
    !generation ||
    typeof subject !== 'string' ||
    (signed
      ? !/^[A-Za-z0-9_-]{22,128}$/.test(generation) ||
        !Number.isSafeInteger(ttl) ||
        ttl <= 0 ||
        ttl > 900000
      : state !== 'signed-out' || subject !== '' || generation !== 'none')
  )
    throw Error('access')
  const expires = start + ttl
  const active = () => !signal.aborted && Date.now() < expires
  const send = async (
    path: string,
    body?: string,
    headers: Record<string, string> = {}
  ) => {
    const r = await request(path, { [header]: generation, ...headers }, body)
    if (r.headers.get(header) !== generation || signal.aborted)
      throw Error('access')
    return r
  }
  const change = async () => {
    const r = await send(signed ? '/auth/sign-out' : '/auth/sign-in', '{}', {
      'X-Exact-Account': signed ? 'exactSignOut' : 'exactSignIn',
      'X-Vx-Workspace': workspace
    })
    const data = await r.json()
    if (
      !r.ok ||
      data.ok !== true ||
      (!signed && data.location !== '/auth/authorize')
    )
      throw Error('access')
    if (!signed)
      sessionStorage.setItem(
        'vx.crm.return',
        JSON.stringify({ workspace, contact })
      )
    signal.throwIfAborted()
    changes.postMessage('changed')
    window.location.assign(signed ? '/connected' : '/auth/authorize')
  }
  const scope = { workspace, contact, account: subject }
  const key = signed ? scopeKey(scope) : ''
  const host: NoteHost = {
    scope,
    active,
    uuid: async () => crypto.randomUUID(),
    read: () => access(key, active),
    replace: async (before, after) =>
      (await access(key, active, { before, after })) === 'ok',
    request: async body => {
      const response = await send(notePath(scope), body || undefined)
      if (
        response.status === 200 &&
        !body &&
        !['reader', 'editor'].includes(
          response.headers.get('Vx-Workspace-Role') ?? ''
        )
      )
        throw Error('access')
      return { status: response.status, text: await response.text() }
    }
  }
  const verify = async (role: string) => {
    if (!active()) throw Error('access')
    const res = await send(notePath(scope))
    if (!res.ok || res.headers.get('Vx-Workspace-Role') !== role || !active())
      throw Error('access')
  }
  return { signed, signal, expires, change, host, verify }
}
