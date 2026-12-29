import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { Button } from '@vezham/react-v3'

import { type LabSession, labProfiles, signInLab } from '@vx/todos/lab-session'

import { AccountWorkspace } from './account-workspace'
import { TaskList } from './task-list'

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}
const route = () => {
  const { hash, hostname, origin, protocol } = window.location
  const local = hostname === '127.0.0.1' || hostname === 'localhost'
  if (hash === '#workspaces' && local) return hash
  if (!hash.startsWith('#account/')) return ''
  const configured =
    protocol === 'https:' && origin === import.meta.env.V_TODOS_ACCOUNT_ORIGIN
  return (local || configured) &&
    window.isSecureContext &&
    navigator.locks &&
    window.BroadcastChannel
    ? hash
    : '#account/'
}

type Profile = (typeof labProfiles)[number]

const openWorkspace = (profile: Profile, signal: AbortSignal) =>
  signInLab(profile, (path, init) => {
    // vx-bot/NOTE: Let issuance finish so a late ticket can be returned.
    // Cancel reads on navigation, but always allow the sign-out POST.
    const timeout = AbortSignal.timeout(5000)
    return fetch(path, {
      ...init,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal:
        init.method === 'GET' ? AbortSignal.any([signal, timeout]) : timeout
    })
  })

const WorkspaceLab = () => {
  const [user, setUser] = useState<LabSession>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const dispose = useRef<(() => void) | null>(null)

  useEffect(() => () => dispose.current?.(), [])

  useEffect(() => {
    if (!user) return
    const timeout = setTimeout(
      () => {
        dispose.current = null
        void user.close()
        setNotice('Session expired. Sign in again.')
        setUser(undefined)
      },
      Math.max(0, user.expiresAt - Date.now())
    )
    return () => clearTimeout(timeout)
  }, [user])

  const choose = async (profile: Profile) => {
    if (dispose.current) return
    const controller = new AbortController()
    dispose.current = () => controller.abort()
    setBusy(true)
    setNotice('')
    try {
      const next = await openWorkspace(profile, controller.signal)
      if (controller.signal.aborted) {
        void next.close()
        return
      }
      dispose.current = () => void next.close()
      setUser(next)
    } catch {
      if (controller.signal.aborted) return
      dispose.current = null
      setNotice('Unable to open this workspace. Check the local test service.')
    }
    setBusy(false)
  }
  if (!user)
    return (
      <section className="todos connected" aria-labelledby="sign-in">
        <h1 className="todos__heading" id="sign-in">
          Choose a workspace
        </h1>
        <p className="todos__empty">
          Local test accounts · Use sample tasks only.
        </p>
        {notice && <p role="alert">{notice}</p>}
        <div className="connected__profiles">
          {labProfiles.map(profile => (
            <Button
              key={profile.label}
              isDisabled={busy}
              onPress={() => void choose(profile)}>
              {profile.label}
            </Button>
          ))}
        </div>
      </section>
    )

  const leave = async (message: string) => {
    dispose.current = null
    setBusy(true)
    setUser(undefined)
    setNotice(message)
    try {
      await user.close()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="todos connected__user">
        <strong>{user.label}</strong>
        <Button variant="ghost" onPress={() => void leave('')}>
          Sign out
        </Button>
      </div>
      <TaskList
        key={user.label}
        identity={user}
        onDenied={message => void leave(message)}
      />
    </>
  )
}

const ConnectedTodos = () => {
  const hash = useSyncExternalStore(subscribe, route, () => '')
  if (hash.startsWith('#account/'))
    return (
      <AccountWorkspace key={hash} workspace={hash.slice('#account/'.length)} />
    )
  return hash === '#workspaces' ? <WorkspaceLab /> : <TaskList />
}
export default ConnectedTodos
