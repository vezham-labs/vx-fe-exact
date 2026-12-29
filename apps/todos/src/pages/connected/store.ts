import {
  type TodoScope,
  type TodoSnapshot,
  type TodoStore,
  emptySnapshot,
  readTodoSnapshot
} from '@vx/todos/connected'

import { openDatabase } from './database'

// vx-bot/NOTE: Keep queue, rows, rejections and cursor in the same IndexedDB record.
export const openTodoStore = async (
  scope: TodoScope,
  changed: () => void,
  retire: () => void,
  invalid: () => void,
  account = false
) => {
  const key = JSON.stringify([scope.accountId, scope.workspaceId])
  let closed = false
  const db = await openDatabase(retire, account)
  const namespace = account ? 'account:' + key : key
  const channel = new BroadcastChannel('todos:' + namespace)
  channel.onmessage = changed
  const checked = (value: unknown) => {
    try {
      return readTodoSnapshot(value, scope)
    } catch (error) {
      invalid()
      throw error
    }
  }
  const transact = (transform?: (previous: TodoSnapshot) => TodoSnapshot) =>
    new Promise<TodoSnapshot>((resolve, reject) => {
      const tx = db.transaction(
        'snapshots',
        transform ? 'readwrite' : 'readonly'
      )
      const table = tx.objectStore('snapshots')
      // vx-bot/NOTE: A missing key starts an empty workspace. A present null or undefined value must stop sync.
      const request = table.openCursor(key)
      let next: TodoSnapshot
      let written = false
      tx.onabort = () => reject(tx.error ?? new Error('Local save failed'))
      tx.oncomplete = () => {
        if (written && !closed) channel.postMessage('changed')
        resolve(next)
      }
      request.onsuccess = () => {
        try {
          const current = request.result
            ? checked(request.result.value)
            : emptySnapshot(scope)
          next = transform ? transform(current) : current
          if (next !== current) {
            table.put(checked(next), key)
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
      navigator.locks.request('vx.todos.sync:' + namespace, run),
    close: () => {
      closed = true
      channel.close()
      db.close()
    }
  }
}
