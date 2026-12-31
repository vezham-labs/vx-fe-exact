import { type NoteHost, notePath, scopeKey } from '@vx/crm/connected'
import { transaction } from '@vx/web-shell/records'
import { accountSession } from '@vx/web-shell/session'

// vx-bot/NOTE: Each CAS decision lives inside one IndexedDB transaction, even across tabs.
// The browser cookie and Exact-Login generation never enter the record.
const access = (
  key: string,
  active: () => boolean,
  update?: { before: string; after: string }
) =>
  new Promise<string>((resolve, reject) => {
    const op = indexedDB.open('vx.crm.pending', 1)
    let blocked = false
    op.onupgradeneeded = () => {
      if (blocked) op.transaction?.abort()
      else op.result.createObjectStore('notes')
    }
    op.onerror = () => reject(Error('storage'))
    op.onblocked = () => {
      blocked = true
      reject(Error('storage'))
    }
    op.onsuccess = () => {
      const db = op.result
      if (blocked || !active()) {
        db.close()
        reject(Error('access'))
        return
      }
      let matched = false
      const result = transaction(
        db,
        'notes',
        key,
        () => '',
        value => {
          if (typeof value !== 'string') throw Error('storage')
          return value
        },
        update
          ? value => {
              matched = value === update.before
              return matched ? update.after : value
            }
          : undefined,
        active
      )
      db.close()
      result.then(
        ({ value }) => resolve(update ? (matched ? 'ok' : '') : value),
        reject
      )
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
  const login = await accountSession(signal, workspace, () => Error('access'))
  const { subject, expiresAt: expires, active, request: send } = login
  const signed = Boolean(subject)
  const change = async () => {
    const target = await login.change(signal)
    if (
      !signed &&
      target?.href !== new URL('/auth/authorize', window.location.origin).href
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
      if (response.status === 200 && !body) {
        const role = login.role(response)
        const text = await response.text()
        let row: unknown
        try {
          row = JSON.parse(text)
        } catch {
          throw Error('access')
        }
        if (
          !row ||
          typeof row !== 'object' ||
          !('role' in row) ||
          row.role !== role
        )
          throw Error('access')
        return { status: response.status, text }
      }
      return { status: response.status, text: await response.text() }
    }
  }
  const verify = async (role: string) => {
    if (!active()) throw Error('access')
    const res = await send(notePath(scope))
    if (!res.ok) throw Error('access')
    login.role(res, role)
  }
  return { signed, signal, expires, change, host, verify }
}
