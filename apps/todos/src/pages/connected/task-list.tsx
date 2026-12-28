import { useState } from 'react'

import { Button, Checkbox, Input } from '@vezham/react-v3'

import { type TodoDraft, draftReader, visibleTodos } from '@vx/todos/connected'
import type { LabSession } from '@vx/todos/lab-session'

import { ConflictReview } from './conflict-review'
import { DraftEditor, fresh } from './draft-editor'
import type { SyncState } from './session'
import { useSession } from './use-session'

const labels: Record<SyncState, string> = {
  offline: 'Offline · Changes stay on this device',
  syncing: 'Syncing…',
  saved: 'Up to date',
  retry: 'Sync interrupted · Try again',
  storage: 'Local storage unavailable',
  blocked: 'Close older Todos tabs and reload to finish updating.',
  upgrade:
    'Another tab requested a database change. Copy any draft below and reload.'
}

const syncLabel = (status: SyncState, conflicts: number, pending: number) => {
  if (conflicts) return 'Review changes'
  if (status === 'saved' && pending) return 'Waiting to sync'
  return labels[status]
}

const StorageNotice = ({
  status,
  entry,
  draft
}: {
  status: 'storage' | 'upgrade'
  entry: string
  draft: TodoDraft | undefined
}) => (
  <section className="todos">
    <h1>My tasks</h1>
    <div className="connected__sync">
      <p role={status === 'upgrade' ? 'alert' : 'status'}>{labels[status]}</p>
    </div>
    {status === 'storage' && (
      <p>
        Copy any draft below before reloading. If the error continues, keep this
        browser’s site data for recovery.
      </p>
    )}
    {entry && <p>{entry}</p>}
    {draft && <p>{draft.title}</p>}
  </section>
)

export const TaskList = ({
  identity,
  onDenied
}: {
  identity?: LabSession
  onDenied?: (message: string) => void
}) => {
  const { available, cached, session, snapshot, status } = useSession(
    identity,
    onDenied
  )
  const { scope } = snapshot
  const [message, setMessage] = useState('')
  const [entry, setEntry] = useState('')
  const [draft, setDraft] = useState<TodoDraft>()
  const [saving, setSaving] = useState(false)
  if (available === false)
    return (
      <section className="todos">
        <h1>Connected Todos</h1>
        <p>Open this preview from the local Todo server.</p>
      </section>
    )
  if (status === 'upgrade' || status === 'storage')
    return <StorageNotice status={status} entry={entry} draft={draft} />
  const list = visibleTodos(snapshot, scope)
  const draftFor = draftReader(snapshot, scope)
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
          {syncLabel(status, errors.length, snapshot.queue.length)}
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
            void commit({ ...fresh(scope), title: entry }, () => setEntry(''))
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
      <ConflictReview
        snapshot={snapshot}
        onDiscard={(id, operation, version) =>
          void session
            ?.discard(id, operation, version)
            .then(discarded =>
              setMessage(
                discarded
                  ? ''
                  : 'This task changed again. Review the latest version.'
              )
            )
            .catch(() => setMessage('Could not discard changes.'))
        }
      />
      {draft && (
        <DraftEditor
          draft={draft}
          setDraft={setDraft}
          clearMessage={() => setMessage('')}
          snapshot={snapshot}
          saving={saving}
          commit={commit}
        />
      )}
      {!list.items.length && session && !errors.length && (
        <p className="todos__empty">
          Your list is clear. Add a task to get started.
        </p>
      )}
      <ul aria-label="Tasks">
        {list.items.map(item => {
          const edit = draftFor(item.resource_id)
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
