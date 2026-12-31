import { useEffect, useState } from 'react'

import { Button } from '@vezham/react-v3'

import { contact as person, route } from '@vx/crm'
import {
  type Session,
  openNote,
  resolveNote,
  saveNote,
  syncNote
} from '@vx/crm/connected'

import '../home/index.css'
import './index.css'
import { browserSession } from './session'

type Account = Awaited<ReturnType<typeof browserSession>>
const selection = () => {
  const { hash } = window.location
  const path = route(hash)
  if (path) return path
  const space = hash === '#account/south' ? 'south' : 'north'
  const fallback = { space, id: 1 }
  if (hash !== '#account/' + space) return fallback
  try {
    const target = JSON.parse(sessionStorage.getItem('vx.crm.return') ?? 'null')
    return target?.workspace === space && person(space, target.contact)
      ? { space, id: Number(target.contact) }
      : fallback
  } catch {
    return fallback
  }
}
const Connected = () => {
  const [account, setAccount] = useState<Account>()
  const [session, setSession] = useState<Session>()
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState('Checking access…')
  const [busy, setBusy] = useState(true)
  const [reload, setReload] = useState(0)
  const [target, setTarget] = useState({ space: 'north', id: 1 })
  useEffect(() => {
    const stop = new AbortController()
    let timer: number | undefined
    let poll: number | undefined
    let verify: (() => void) | undefined
    const hide = () => {
      if (stop.signal.aborted) return
      stop.abort()
      window.clearInterval(poll)
      setSession(undefined)
      setAccount(undefined)
      setDraft('')
      setMessage('Session unavailable. Check your access and try again.')
      setBusy(false)
    }
    const changed = () => {
      hide()
      setMessage('Your session changed in another tab. Refresh to continue.')
    }
    const visit = async () => {
      const item = selection()
      setTarget(item)
      const user = await browserSession(
        stop.signal,
        item.space,
        item.id,
        changed
      )
      if (stop.signal.aborted) return
      setAccount(user)
      if (!user.signed) {
        setMessage('Sign in to see shared notes.')
        setBusy(false)
        return
      }
      timer = window.setTimeout(hide, Math.max(0, user.expires - Date.now()))
      const opened = await openNote(user.host)
      if (stop.signal.aborted) return
      setSession(opened)
      setMessage(
        opened.state.pending ? 'Recovered a queued change.' : 'Up to date'
      )
      setBusy(false)
      verify = () => {
        if (stop.signal.aborted) return
        // vx-bot/NOTE: Only the service can confirm access. A failed network
        // probe leaves the original offline deadline in force.
        user.verify(opened.role).catch((error: unknown) => {
          if (
            user.host.active() &&
            (error instanceof TypeError ||
              (error instanceof DOMException && error.name === 'TimeoutError'))
          )
            return
          hide()
        })
      }
      poll = window.setInterval(verify, 30000)
      window.addEventListener('online', verify)
      window.addEventListener('focus', verify)
    }
    void visit().catch(hide)
    const navigate = () => {
      hide()
      setReload(n => n + 1)
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('pagehide', hide)
    return () => {
      stop.abort()
      window.clearTimeout(timer)
      window.clearInterval(poll)
      if (verify) {
        window.removeEventListener('online', verify)
        window.removeEventListener('focus', verify)
      }
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('pagehide', hide)
    }
  }, [reload])
  const refresh = () => {
    setSession(undefined)
    setAccount(undefined)
    setBusy(true)
    setDraft('')
    setMessage('Checking access…')
    setReload(n => n + 1)
  }
  const toggle = async () => {
    if (!account || busy) return
    setBusy(true)
    setSession(undefined)
    setDraft('')
    try {
      await account.change()
    } catch {
      if (!account.signal.aborted) refresh()
    }
  }
  const update = async (action: 'save' | 'sync' | 'mine' | 'remote') => {
    if (!session || !account || busy) return
    const host = account.host
    setBusy(true)
    try {
      const next =
        action === 'save'
          ? await saveNote(host, session, draft)
          : action === 'sync'
            ? await syncNote(host, session)
            : await resolveNote(host, session, action === 'mine')
      if (!host.active()) return
      setSession(next)
      setDraft('')
      setMessage(
        next.state.remote
          ? 'Choose which note to keep.'
          : next.state.pending
            ? 'Saved on this device.'
            : 'Up to date'
      )
    } catch (error) {
      if (!host.active()) return
      if (error instanceof Error && error.message === 'draft')
        setMessage('Enter a different note of up to 240 characters.')
      else if (
        action === 'sync' &&
        error instanceof Error &&
        (error.name === 'TypeError' ||
          error.name === 'TimeoutError' ||
          error.message === 'unavailable')
      )
        setMessage('No confirmation. Retry the queued change.')
      else {
        setSession(undefined)
        setDraft('')
        setMessage('Access or stored data changed. Refresh before continuing.')
      }
    } finally {
      if (host.active()) setBusy(false)
    }
  }
  const current = person(target.space, target.id)
  const state = session?.state
  return (
    <div className="crm crm-connected">
      <header className="crm-top">
        <a className="crm-brand" href={'/#/' + target.space + '/' + target.id}>
          Vezham CRM
        </a>
        <div className="crm-tools">
          {account?.signed && <span>{account.host.scope.account}</span>}
          {account && (
            <Button
              size="sm"
              variant="ghost"
              className="crm-quiet"
              isDisabled={busy}
              onPress={() => void toggle()}>
              {account.signed ? 'Sign out' : 'Sign in'}
            </Button>
          )}
        </div>
      </header>
      <article>
        <p className="crm-context">
          {target.space} · Contact #{target.id}
        </p>
        <h1>{current?.name}</h1>
        <p>{current?.company}</p>
        <section>
          <div className="crm-row">
            <h2>Shared note</h2>
            {state && <span>Revision {state.accepted.version}</span>}
          </div>
          {state?.accepted.note && (
            <p className="crm-copy">{state.accepted.note}</p>
          )}
          {session?.role === 'reader' && <p>Read only</p>}
          {session?.role === 'editor' &&
            state &&
            (state.pending ? (
              <>
                <h3>Your change</h3>
                <p className="crm-copy">{state.pending.note}</p>
                {state.remote ? (
                  <>
                    <h3>Shared change</h3>
                    <p className="crm-copy">{state.remote.note}</p>
                    <div className="crm-row">
                      <Button
                        className="crm-primary"
                        isDisabled={busy}
                        onPress={() => void update('mine')}>
                        Keep mine
                      </Button>
                      <Button
                        isDisabled={busy}
                        variant="secondary"
                        onPress={() => void update('remote')}>
                        Use remote
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button
                    className="crm-primary"
                    isDisabled={busy}
                    onPress={() => void update('sync')}>
                    Sync
                  </Button>
                )}
              </>
            ) : (
              <>
                <label htmlFor="new-note">New note</label>
                <textarea
                  id="new-note"
                  value={draft}
                  maxLength={240}
                  disabled={busy}
                  onChange={event => setDraft(event.target.value)}
                />
                <Button
                  className="crm-primary"
                  isDisabled={busy || !draft.trim()}
                  onPress={() => void update('save')}>
                  Save offline
                </Button>
              </>
            ))}
          <p role="status">{message}</p>
          {!busy && (!account || account.signed) && (
            <Button
              variant="ghost"
              className="crm-quiet"
              isDisabled={!!draft}
              onPress={refresh}>
              Refresh
            </Button>
          )}
        </section>
      </article>
    </div>
  )
}
export default Connected
