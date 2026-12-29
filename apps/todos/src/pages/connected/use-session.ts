import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore
} from 'react'

import { type TodoSnapshot, emptySnapshot } from '@vx/todos/connected'

import { type SyncState, type WorkspaceIdentity, connect } from './session'
import { scope as fallback } from './transport'

const workerPath =
  '/todos-offline.js?build=' + encodeURIComponent(import.meta.url)
const controlled = () => {
  const worker = navigator.serviceWorker?.controller
  return (
    worker?.state === 'activated' &&
    worker.scriptURL === window.location.origin + workerPath
  )
}

// vx-bot/NOTE: Registration can resolve while the prior version still
// controls the tab. Activation and takeover are separate browser events.
const subscribeToWorker = (notify: () => void) => {
  const workers = navigator.serviceWorker
  if (!workers) return () => undefined
  let current = workers.controller
  const change = () => {
    current?.removeEventListener('statechange', notify)
    current = workers.controller
    current?.addEventListener('statechange', notify)
    notify()
  }
  current?.addEventListener('statechange', notify)
  workers.addEventListener('controllerchange', change)
  return () => {
    workers.removeEventListener('controllerchange', change)
    current?.removeEventListener('statechange', notify)
  }
}

export const useSession = (
  identity?: WorkspaceIdentity,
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
    () =>
      identity?.account ||
      ['localhost', '127.0.0.1'].includes(window.location.hostname),
    () => false
  )
  const cached = useSyncExternalStore(
    subscribeToWorker,
    controlled,
    () => false
  )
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
    if (
      !identity?.account &&
      'serviceWorker' in navigator &&
      import.meta.env.PROD
    ) {
      void navigator.serviceWorker
        .register(workerPath, { scope: '/connected' })
        .catch(() => {
          // vx-bot/NOTE: A failed update leaves any active controller in charge.
        })
    }
    return () => {
      active = false
      current?.close()
    }
  }, [available, identity])
  return { available, cached, session, snapshot, status }
}
