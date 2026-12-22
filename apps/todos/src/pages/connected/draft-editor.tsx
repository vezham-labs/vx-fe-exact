import { Button, Input } from '@vezham/react-v3'

import {
  type TodoDraft,
  type TodoScope,
  type TodoSnapshot,
  newDraft,
  openDraft
} from '@vx/todos/connected'

export const fresh = (scope: TodoScope) =>
  newDraft(scope, crypto.randomUUID(), new Date().toISOString())

export const DraftEditor = ({
  draft,
  snapshot,
  setDraft,
  clearMessage,
  saving,
  commit
}: {
  draft: TodoDraft
  snapshot: TodoSnapshot
  setDraft: (draft?: TodoDraft) => void
  clearMessage: () => void
  saving: boolean
  commit: (draft: TodoDraft, done?: () => void) => Promise<void>
}) => {
  const latest = openDraft(snapshot, snapshot.scope, draft.resourceId)
  const stale =
    !latest ||
    latest.version !== draft.version ||
    latest.operationId !== draft.operationId
  return (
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
        onChange={event => setDraft({ ...draft, title: event.target.value })}
      />
      {stale && (
        <p role="alert">
          {latest
            ? 'Changed elsewhere — ' + latest.title
            : 'The original is no longer editable.'}{' '}
          Save your draft as a new task or cancel to keep the latest version.
        </p>
      )}
      <div className="connected__actions">
        <Button
          type="button"
          variant="ghost"
          isDisabled={saving}
          onPress={() => {
            setDraft(undefined)
            clearMessage()
          }}>
          Cancel
        </Button>
        {stale ? (
          <Button
            type="button"
            isDisabled={!draft.title.trim() || saving}
            onPress={() =>
              void commit(
                {
                  ...fresh(snapshot.scope),
                  title: draft.title,
                  done: draft.done
                },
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
  )
}
