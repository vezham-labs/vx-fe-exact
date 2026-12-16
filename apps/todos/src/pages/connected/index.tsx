import { useEffect, useState, useSyncExternalStore } from 'react'

import { Button, Checkbox, Input } from '@vezham/react-v3'

import {
  type TodoDraft,
  type TodoSnapshot,
  emptySnapshot,
  newDraft,
  openDraft,
  visibleTodos
} from '@vx/todos/connected'

import { type SyncState, connect } from './session'
import { scope } from './transport'

const labels: Record<SyncState, string> = {
  offline: 'Offline · Changes stay on this device',
  syncing: 'Syncing…',
  saved: 'Up to date',
  retry: 'Sync interrupted · Try again',
  storage: 'Local storage unavailable'
}

const ConnectedTodos = () => {
  const [snapshot, setSnapshot] = useState<TodoSnapshot>(() =>
    emptySnapshot(scope)
  )
  const [session, setSession] = useState<Awaited<ReturnType<typeof connect>>>()
  const [status, setStatus] = useState<SyncState>('syncing')
  const [message, setMessage] = useState('')
  const [entry, setEntry] = useState('')
  const [draft, setDraft] = useState<TodoDraft>()
  const [saving, setSaving] = useState(false)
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
      .catch(() => {
        if (active) setStatus('storage')
      })
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker
        .register(
          '/todos-offline.js?build=' + encodeURIComponent(import.meta.url),
          { scope: '/connected' }
        )
        .then(async () => {
          const registration = await navigator.serviceWorker.ready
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
  if (available === false)
    return (
      <section className="todos">
        <h1>Connected Todos</h1>
        <p>Open this preview from the local Todo server.</p>
      </section>
    )
  const list = visibleTodos(snapshot, scope)
  const errors = Object.keys(snapshot.blocked)
  const commit = async (value: TodoDraft, done?: () => void) => {
    if (!session || saving) return
    setSaving(true)
    setMessage('')
    try {
      const result = await session.save(value)
      if (result === 'queued') done?.()
      if (result === 'invalid')
        setMessage('Enter a title with 1 to 200 characters.')
      if (result === 'stale')
        setMessage(
          'This task changed elsewhere. Your draft is still here. Cancel to use the latest version, or save a copy.'
        )
    } catch {
      setMessage('Could not save on this device. Try again.')
    } finally {
      setSaving(false)
    }
  }
  const fresh = () =>
    newDraft(scope, crypto.randomUUID(), new Date().toISOString())
  const latest = draft && openDraft(snapshot, scope, draft.resourceId)
  const stale =
    !!draft &&
    (!latest ||
      latest.version !== draft.version ||
      latest.operationId !== draft.operationId)
  return (
    <section className="todos connected" aria-labelledby="list-name">
      <header className="todos__header">
        <h1 className="todos__heading" id="list-name">
          My tasks
        </h1>
        <output className="todos__count">
          {list.remaining} {list.remaining === 1 ? 'item' : 'items'} left
        </output>
      </header>
      <div className="connected__sync">
        <span role="status" data-offline-ready={cached}>
          {errors.length
            ? 'Review changes'
            : status === 'saved' && snapshot.queue.length
              ? 'Waiting to sync'
              : labels[status]}
        </span>
        <Button
          variant="ghost"
          isDisabled={!session || status === 'syncing'}
          onPress={() => void session?.sync()}>
          Sync now
        </Button>
      </div>
      <form
        className="todos__form"
        onSubmit={event => {
          event.preventDefault()
          if (entry.trim())
            void commit({ ...fresh(), title: entry }, () => setEntry(''))
        }}>
        <Input
          aria-label="New todo"
          placeholder="What needs doing?"
          className="todos__input"
          value={entry}
          disabled={saving}
          onChange={event => setEntry(event.target.value)}
        />
        <Button type="submit" isDisabled={!session || !entry.trim() || saving}>
          Add
        </Button>
      </form>
      {message && <p role="alert">{message}</p>}
      {errors.map(id => {
        const chain = snapshot.queue.filter(op => op.resource_id === id)
        const remote = snapshot.rows[id]?.row
        if (!chain.length) return null
        const local = chain[chain.length - 1]
        return (
          <section
            key={id}
            className="connected__review"
            aria-label="Conflicting edit">
            <h2>Review this task</h2>
            <p>
              Your change — {local.deleted ? 'Delete ' : ''}
              {local.title} ({local.done ? 'completed' : 'active'})
            </p>
            <p>
              Server —{' '}
              {remote && !remote.deleted
                ? remote.title +
                  ' (' +
                  (remote.done ? 'completed' : 'active') +
                  ')'
                : 'No current task'}
            </p>
            <Button
              variant="secondary"
              onPress={() =>
                void session
                  ?.discard(id, chain[0].operation_id)
                  .catch(() => setMessage('Could not discard changes.'))
              }>
              Discard local changes
            </Button>
          </section>
        )
      })}
      {draft && (
        <form
          className="connected__editor"
          onSubmit={event => {
            event.preventDefault()
            if (stale) return
            void commit(draft, () => setDraft(undefined))
          }}>
          <h2>Edit task</h2>
          <Input
            aria-label="Edit title"
            className="todos__input"
            value={draft.title}
            disabled={saving}
            onChange={event =>
              setDraft({ ...draft, title: event.target.value })
            }
          />
          {stale && (
            <p role="alert">
              {latest
                ? 'Changed elsewhere — ' + latest.title
                : 'The original is no longer editable.'}{' '}
              Save your draft as a new task or cancel to keep the latest
              version.
            </p>
          )}
          <div className="connected__actions">
            <Button
              type="button"
              variant="ghost"
              isDisabled={saving}
              onPress={() => {
                setDraft(undefined)
                setMessage('')
              }}>
              Cancel
            </Button>
            {stale ? (
              <Button
                type="button"
                isDisabled={!draft.title.trim() || saving}
                onPress={() =>
                  void commit(
                    { ...fresh(), title: draft.title, done: draft.done },
                    () => setDraft(undefined)
                  )
                }>
                Save a copy
              </Button>
            ) : (
              <Button type="submit" isDisabled={!draft.title.trim() || saving}>
                Save
              </Button>
            )}
          </div>
        </form>
      )}
      {!list.items.length && session && !errors.length && (
        <p className="todos__empty">
          Your list is clear. Add a task to get started.
        </p>
      )}
      <ul aria-label="Tasks">
        {list.items.map(item => {
          const edit = openDraft(snapshot, scope, item.resource_id)
          const disabled = !edit || saving || !!draft
          return (
            <li key={item.resource_id} className="todos__row">
              <Checkbox
                className="todos__checkbox"
                isSelected={item.done}
                isDisabled={disabled}
                onChange={done => {
                  if (edit) void commit({ ...edit, done })
                }}>
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <span className="todos__title">{item.title}</span>
                </Checkbox.Content>
              </Checkbox>
              <div className="connected__actions">
                <Button
                  variant="ghost"
                  aria-label={'Edit ' + item.title}
                  isDisabled={disabled}
                  onPress={() => setDraft(edit)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  className="todos__delete"
                  aria-label={'Delete ' + item.title}
                  isDisabled={disabled}
                  onPress={() => {
                    if (edit) void commit({ ...edit, deleted: true })
                  }}>
                  Delete
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
export default ConnectedTodos
