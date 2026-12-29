import {
  TodoAccessError,
  type TodoDraft,
  type TodoScope,
  type TodoSnapshot,
  type TodoStore,
  discardReviewed,
  saveDraft,
  syncTodos
} from '@vx/todos/connected'

import { openTodoStore } from './store'
import { scope as fallback, service } from './transport'

export type WorkspaceIdentity = {
  readonly account?: boolean
  readonly scope: TodoScope
  assertActive(): void
  sync(store: TodoStore): ReturnType<typeof syncTodos>
}

export type SyncState =
  'offline' | 'saved' | 'syncing' | 'retry' | 'storage' | 'upgrade' | 'blocked'

export const connect = async (
  render: (value: TodoSnapshot) => void,
  status: (value: SyncState) => void,
  identity: WorkspaceIdentity | undefined,
  deny: (message: string) => void,
  mounted: () => boolean
) => {
  const scope = identity?.scope ?? fallback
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
    identity?.assertActive()
    if (active) render(next)
  }
  const store = await openTodoStore(
    scope,
    () => void refresh().catch(failed),
    () => {
      if (!active) return
      close()
      status('upgrade')
    },
    () => {
      if (!active) return
      close()
      status('storage')
    },
    identity?.account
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
      if (!active) return
      if (!navigator.onLine) {
        status('offline')
        return
      }
      status('syncing')
      const result = await store.exclusive(() =>
        identity
          ? identity.sync(store)
          : syncTodos(store, service, scope, () => active)
      )
      if (!active) return
      await refresh()
      if (!active) return
      status('saved')
      attempts = 0
      if (result.more) again = true
    } catch (error) {
      if (active && error instanceof TodoAccessError) {
        close()
        deny(
          error.status === 403
            ? 'Access to this workspace was removed.'
            : 'Session ended. Sign in again.'
        )
        return
      }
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
  if (mounted()) void sync()
  else close()
  return {
    sync,
    save: async (draft: TodoDraft) => {
      const operation = crypto.randomUUID()
      let result: 'invalid' | 'stale' | 'queued' = 'invalid'
      await store.update(latest => {
        identity?.assertActive()
        const change = saveDraft(latest, draft, operation)
        result = change.status
        return change.status === 'queued' ? change.state : latest
      })
      await refresh()
      void sync()
      return result as 'invalid' | 'stale' | 'queued'
    },
    discard: async (id: string, operation: string, version: number) => {
      let discarded = false
      await store.update(latest => {
        identity?.assertActive()
        const next = discardReviewed(latest, scope, id, operation, version)
        discarded = next !== latest
        return next
      })
      await refresh()
      void sync()
      return discarded
    },
    close
  }
}
