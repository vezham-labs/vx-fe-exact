import {
  type TodoScope,
  type TodoSnapshot,
  type TodoStore,
  emptySnapshot,
  readTodoSnapshot
} from '@vx/todos/connected'
import { transaction } from '@vx/web-shell/records'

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
  const transact = async (
    transform?: (previous: TodoSnapshot) => TodoSnapshot
  ) => {
    const { value, written } = await transaction(
      db,
      'snapshots',
      key,
      () => emptySnapshot(scope),
      checked,
      transform,
      () => !closed
    )
    if (written && !closed) channel.postMessage('changed')
    return value
  }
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
