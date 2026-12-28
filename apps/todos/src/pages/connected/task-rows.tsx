import { memo } from 'react'

import { Button, Checkbox } from '@vezham/react-v3'

import {
  type TodoDraft,
  type TodoRow,
  type TodoSnapshot,
  draftReader
} from '@vx/todos/connected'

// vx-bot/NOTE: Typing in either editor leaves the task controls unchanged.
// A new snapshot must rebuild draft actions with the latest versions and conflicts.
export const TaskRows = memo(function TaskRows({
  items,
  snapshot,
  locked,
  onEdit,
  commit
}: {
  items: readonly TodoRow[]
  snapshot: TodoSnapshot
  locked: boolean
  onEdit: (draft: TodoDraft | undefined) => void
  commit: (draft: TodoDraft) => Promise<void>
}) {
  const draftFor = draftReader(snapshot, snapshot.scope)
  return (
    <ul aria-label="Tasks">
      {items.map(item => {
        const edit = draftFor(item.resource_id)
        const disabled = !edit || locked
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
                onPress={() => onEdit(edit)}>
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
  )
})
