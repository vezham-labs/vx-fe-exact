import { useEffect, useState, useSyncExternalStore } from 'react'

import { type TodoSnapshot, emptySnapshot } from '@vx/todos/connected'

import { type SyncState, connect } from './session'
import { scope } from './transport'

export const useSession = () => {
  const [snapshot, setSnapshot] = useState<TodoSnapshot>(() =>
    emptySnapshot(scope)
  )
  const [session, setSession] = useState<Awaited<ReturnType<typeof connect>>>()
  const [status, setStatus] = useState<SyncState>('syncing')
  const available = useSyncExternalStore(
    () => () => undefined,
    () => ['localhost', '127.0.0.1'].includes(window.location.hostname),
    () => false
  )
  const [cached, setCached] = useState(false)
  useEffect(() => {
    if (!available) return
    let active = true
    let current: Awaited<ReturnType<typeof connect>> | undefined
    void connect(
      value => {
        if (active) setSnapshot(value)
      },
      value => {
        if (active) setStatus(value)
      }
    )
      .then(result => {
        if (!active) return result.close()
        current = result
        setSession(result)
      })
      .catch(error => {
        if (active)
          setStatus(
            error instanceof DOMException && error.name === 'BlockedError'
              ? 'blocked'
              : 'storage'
          )
      })
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker
        .register(
          '/todos-offline.js?build=' + encodeURIComponent(import.meta.url),
          { scope: '/connected' }
        )
        .then(() => navigator.serviceWorker.ready)
        .then(registration => {
          if (active && new URL(registration.scope).pathname === '/connected')
            setCached(true)
        })
        .catch(() => {
          if (active) setCached(false)
        })
    }
    return () => {
      active = false
      current?.close()
    }
  }, [available])
  return { available, cached, session, snapshot, status }
}
