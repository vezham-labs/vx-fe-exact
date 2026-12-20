import {
  type TodoDraft,
  type TodoSnapshot,
  discardRejected,
  saveDraft,
  syncTodos
} from '@vx/todos/connected'

import { openTodoStore } from './store'
import { scope, service } from './transport'

export type SyncState =
  'offline' | 'saved' | 'syncing' | 'retry' | 'storage' | 'upgrade' | 'blocked'

export const connect = async (
  render: (value: TodoSnapshot) => void,
  status: (value: SyncState) => void
) => {
  let active = true
  let busy = false
  let again = false
  let attempts = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const failed = () => {
    if (active) status('storage')
  }
  const refresh = async () => {
    const next = await store.read()
    if (active) render(next)
  }
  const store = await openTodoStore(
    scope,
    () => void refresh().catch(failed),
    () => {
      if (!active) return
      close()
      status('upgrade')
    }
  )

  const sync = async () => {
    if (!active) return
    if (busy) {
      again = true
      return
    }
    clearTimeout(timer)
    busy = true
    try {
      await refresh()
      if (!navigator.onLine) {
        status('offline')
        return
      }
      if (!active) return
      status('syncing')
      const result = await store.exclusive(() =>
        syncTodos(store, service, scope, () => active)
      )
      if (!active) return
      await refresh()
      status('saved')
      attempts = 0
      if (result.more) again = true
    } catch {
      if (active) {
        status(navigator.onLine ? 'retry' : 'offline')
        if (attempts < 4 && navigator.onLine)
          timer = setTimeout(sync, 1000 * 2 ** attempts++)
      }
    } finally {
      busy = false
      if (active && again) {
        again = false
        clearTimeout(timer)
        timer = setTimeout(sync, 50)
      }
    }
  }
  const resume = () => {
    if (!document.hidden) void sync()
  }
  const offline = () => status('offline')
  const close = () => {
    if (!active) return
    active = false
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
    window.removeEventListener('offline', offline)
    store.close()
  }
  window.addEventListener('online', resume)
  window.addEventListener('offline', offline)
  document.addEventListener('visibilitychange', resume)
  void sync()
  return {
    sync,
    save: async (draft: TodoDraft) => {
      const operation = crypto.randomUUID()
      let result: 'invalid' | 'stale' | 'queued' = 'invalid'
      await store.update(latest => {
        const change = saveDraft(latest, draft, operation)
        result = change.status
        return change.status === 'queued' ? change.state : latest
      })
      await refresh()
      void sync()
      return result as 'invalid' | 'stale' | 'queued'
    },
    discard: async (id: string, operationId: string) => {
      await store.update(latest => {
        const head = latest.queue.find(op => op.resource_id === id)
        if (!head || head.operation_id !== operationId) return latest
        return discardRejected(latest, { scope, body: head })
      })
      await refresh()
      void sync()
    },
    close
  }
}
