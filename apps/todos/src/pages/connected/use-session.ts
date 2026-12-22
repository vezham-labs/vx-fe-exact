import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore
} from 'react'

import { type TodoSnapshot, emptySnapshot } from '@vx/todos/connected'
import type { LabSession } from '@vx/todos/lab-session'

import { type SyncState, connect } from './session'
import { scope as fallback } from './transport'

export const useSession = (
  identity?: LabSession,
  onDenied?: (message: string) => void
) => {
  const deny = useEffectEvent((message: string) => onDenied?.(message))
  const scope = identity?.scope ?? fallback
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
      },
      identity,
      message => {
        if (active) deny(message)
      },
      () => active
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
  }, [available, identity])
  return { available, cached, session, snapshot, status }
}
