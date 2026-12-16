import {
  type TodoScope,
  type TodoSnapshot,
  type TodoStore,
  emptySnapshot
} from '@vx/todos/connected'

// vx-bot/NOTE: Keep queue, rows, rejections and cursor in the same IndexedDB record.
export const openTodoStore = async (scope: TodoScope, changed: () => void) => {
  const key = JSON.stringify([scope.accountId, scope.workspaceId])
  let closed = false
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('vx.todos.lab', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('snapshots')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  const channel = new BroadcastChannel('todos:' + key)
  channel.onmessage = changed
  const transact = (transform?: (previous: TodoSnapshot) => TodoSnapshot) =>
    new Promise<TodoSnapshot>((resolve, reject) => {
      const tx = db.transaction(
        'snapshots',
        transform ? 'readwrite' : 'readonly'
      )
      const table = tx.objectStore('snapshots')
      const request = table.get(key)
      let next: TodoSnapshot
      let written = false
      tx.onabort = () => reject(tx.error ?? new Error('Local save failed'))
      tx.oncomplete = () => {
        if (written && !closed) channel.postMessage('changed')
        resolve(next)
      }
      request.onsuccess = () => {
        try {
          const current: TodoSnapshot = request.result ?? emptySnapshot(scope)
          if (
            current.scope.accountId !== scope.accountId ||
            current.scope.workspaceId !== scope.workspaceId
          )
            throw new Error('Wrong Todo scope')
          next = transform ? transform(current) : current
          if (next !== current) {
            table.put(next, key)
            written = true
          }
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  const store: TodoStore = {
    read: () => transact(),
    update: async fn => {
      await transact(fn)
    }
  }
  return {
    ...store,
    exclusive: <T>(run: () => Promise<T>) =>
      navigator.locks.request('vx.todos.sync:' + key, run),
    close: () => {
      closed = true
      channel.close()
      db.close()
    }
  }
}
