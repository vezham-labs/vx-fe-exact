import { useEffect, useState } from 'react'

import { Button } from '@vezham/react-v3'

import { TodoAccessError } from '@vx/todos/connected'

import { accountLogin } from './account-session'
import { ReaderTasks } from './reader-tasks'
import { TaskList } from './task-list'

type Login = Awaited<ReturnType<typeof accountLogin>>
type Identity = Awaited<ReturnType<Login['open']>>
type View = {
  identity?: Identity
  refresh?: () => void
  message?: string
  label: string
  action: () => void
  denied?: (reason: string) => void
}

const watchAccount = (
  workspace: string,
  show: (view: View | undefined) => void
) => {
  const channel = new BroadcastChannel('vx.todos.account')
  const lock = 'vx.todos.login'
  let owner = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let interval: ReturnType<typeof setInterval> | undefined
  let login: Login | undefined
  let reading = false
  let disposed = false
  const clear = () => {
    owner.abort()
    clearTimeout(timer)
    clearInterval(interval)
    login = undefined
    reading = false
    owner = new AbortController()
    return owner.signal
  }
  const fail = (message: string) => {
    if (disposed) return
    clear()
    show({ message, label: 'Check session', action: check })
  }
  const changed = () =>
    fail('Your session changed. Check your account before continuing.')
  const change = async (prior: Login) => {
    const signal = clear()
    show(undefined)
    try {
      await navigator.locks.request(lock, { signal }, () =>
        prior.change(signal)
      )
      if (signal.aborted) return
      channel.postMessage('changed')
      void check()
    } catch {
      if (!signal.aborted) {
        channel.postMessage('check')
        fail(
          prior.subject
            ? 'Sign-out could not be confirmed. Reconnect and check your session.'
            : 'Unable to confirm sign-in.'
        )
      }
    }
  }
  const check = async () => {
    if (disposed) return
    const signal = clear()
    show(undefined)
    try {
      const result = await navigator.locks.request(
        lock,
        { signal, mode: 'shared' },
        () => accountLogin(signal, workspace)
      )
      if (signal.aborted) return
      login = result
      channel.postMessage('check')
      const action = () => {
        if (!signal.aborted) void change(result)
      }
      if (!result.subject) {
        show({ label: 'Sign in', action })
        return
      }
      const identity = await result.open(workspace)
      if (signal.aborted) return
      reading = identity.role === 'reader'
      // vx-bot/NOTE: Membership can change even without provider logout.
      // Checking access never moves the original session deadline.
      interval = setInterval(() => {
        if (!signal.aborted && !document.hidden && navigator.onLine)
          recheck(identity)
      }, 30000)
      timer = setTimeout(
        () => fail('Check your session to continue.'),
        Math.max(0, identity.expiresAt - Date.now())
      )
      show({
        identity,
        refresh: check,
        label: 'Sign out',
        action,
        denied: message => {
          if (!signal.aborted) fail(message)
        }
      })
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof TodoAccessError && error.status === 403 && login) {
        const signedIn = login
        show({
          message: 'Access to this workspace was denied.',
          label: 'Sign out',
          action: () => void change(signedIn)
        })
      } else fail('Unable to confirm workspace access.')
    }
  }
  const recheck = (identity?: Identity) => {
    const active = login
    if (!active) return
    const request = identity ? identity.checkAccess() : active.current()
    void request.catch((error: unknown) => {
      // vx-bot/NOTE: A transient network failure during a background check
      // must not discard a draft. A server refusal still closes the editor.
      if (
        identity &&
        (error instanceof TypeError ||
          (error instanceof DOMException && error.name === 'TimeoutError'))
      )
        return
      if (active === login) changed()
    })
  }
  const focus = () => {
    if (document.hidden || !navigator.onLine) return
    if (reading) void check()
    else recheck()
  }
  // vx-bot/NOTE: Editors already revalidate in the sync queue on reconnect.
  const online = () => {
    if (reading) focus()
  }
  channel.onmessage = event => {
    if (event.data === 'changed') changed()
    else if (event.data === 'check') recheck()
  }
  window.addEventListener('pagehide', changed)
  document.addEventListener('visibilitychange', focus)
  window.addEventListener('online', online)
  void check()
  return () => {
    disposed = true
    clear()
    channel.close()
    window.removeEventListener('pagehide', changed)
    document.removeEventListener('visibilitychange', focus)
    window.removeEventListener('online', online)
  }
}

export const AccountWorkspace = ({ workspace }: { workspace: string }) => {
  const [view, setView] = useState<View>()
  const enabled = /^[a-z][a-z0-9-]{0,62}$/.test(workspace)
  useEffect(() => {
    return enabled ? watchAccount(workspace, setView) : undefined
  }, [enabled, workspace])
  if (!enabled) return <p role="alert">This workspace is unavailable.</p>
  if (!view) return <p role="status">Checking session…</p>
  const identity = view.identity
  const button = <Button onPress={view.action}>{view.label}</Button>
  if (!identity)
    return (
      <section className="todos connected" aria-labelledby="account-heading">
        <h1 className="todos__heading" id="account-heading">
          Workspace · {workspace}
        </h1>
        {view.message && <p role="alert">{view.message}</p>}
        {button}
      </section>
    )
  return (
    <>
      <div className="todos connected__user">
        <strong>
          {identity.scope.accountId} · {workspace}
        </strong>
        {button}
      </div>
      {identity.role === 'reader' ? (
        <ReaderTasks list={identity.list} refresh={view.refresh} />
      ) : (
        <TaskList identity={identity} onDenied={view.denied} />
      )}
    </>
  )
}
