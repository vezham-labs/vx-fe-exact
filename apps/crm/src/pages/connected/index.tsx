import { useEffect, useState } from 'react'

import { Button } from '@vezham/react-v3'

import { contact as person, route } from '@vx/crm'
import {
  type Session,
  resolveNote,
  saveNote,
  syncNote
} from '@vx/crm/connected'

import '../home/index.css'
import './index.css'
import { type Account, watchContact } from './watch'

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
const missingReceipt = (error: unknown) =>
  error instanceof Error &&
  (error.name === 'TypeError' ||
    error.name === 'TimeoutError' ||
    error.message === 'unavailable')

const Connected = () => {
  const [account, setAccount] = useState<Account>()
  const [session, setSession] = useState<Session>()
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState('Checking access…')
  const [pending, setPending] = useState<AbortSignal | 'opening' | undefined>(
    'opening'
  )
  const busy = pending !== undefined
  const [reload, setReload] = useState(0)
  const [target, setTarget] = useState({ space: 'north', id: 1 })
  const refresh = () => {
    setSession(undefined)
    setAccount(undefined)
    setPending('opening')
    setDraft('')
    setMessage('Checking access…')
    setReload(n => n + 1)
  }
  useEffect(() => {
    const item = selection()
    const stop = watchContact(item, next => {
      setTarget(item)
      setAccount(next.account)
      setSession(next.session)
      setMessage(next.message)
      setDraft('')
      setPending(undefined)
    })
    const navigate = () => {
      stop()
      refresh()
    }
    window.addEventListener('hashchange', navigate)
    return () => {
      stop()
      window.removeEventListener('hashchange', navigate)
    }
  }, [reload])
  const toggle = async () => {
    if (!account || busy) return
    setPending(account.signal)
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
    setPending(account.signal)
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
      else if (action === 'sync' && missingReceipt(error))
        setMessage('No confirmation. Retry the queued change.')
      else {
        setSession(undefined)
        setDraft('')
        setMessage('Access or stored data changed. Refresh before continuing.')
      }
    } finally {
      // vx-bot/NOTE: A late reply must never unlock a new contact's editor.
      setPending(owner => (owner === account.signal ? undefined : owner))
    }
  }
  if (pending === 'opening')
    return (
      <div className="crm crm-connected">
        <p role="status">{message}</p>
      </div>
    )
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
