import { type Ref, memo } from 'react'

import {
  Add,
  Folder,
  Magnifier,
  Notebook,
  Notes,
  Pin,
  TrashBinMinimalistic
} from '@vezham/icons-react'
import { Button, Input } from '@vezham/react-v3'

import { type Notebook as Book, type Note, folders, matches } from '@vx/notes'

interface Props {
  createButton: Ref<HTMLButtonElement>
  book: Book
  query: string
  group: string
  items: Note[]
  selected?: number
  locked: boolean
  start: () => void
  choose: (group: string) => void
  search: (query: string) => void
  open: (id: number) => void
}

// vx-bot/NOTE: Filtering preserves the objects of matching notes. Reuse
// their buttons until the note, selection or editor lock changes.
const Entry = memo(function Entry({
  item,
  selected,
  locked,
  open
}: {
  item: Note
  selected: boolean
  locked: boolean
  open: Props['open']
}) {
  return (
    <Button
      className="vn-entry"
      variant="ghost"
      aria-pressed={selected}
      isDisabled={locked}
      onPress={() => open(item.id)}>
      <span className="vn-entry-heading">
        {item.pinned && <Pin size={15} />}
        <strong>{item.title}</strong>
      </span>
      <span>
        {item.body.replace(/[#*_~]/g, '').trim() || 'No additional text'}
      </span>
      {item.folder && (
        <small>
          <Folder size={13} />
          {item.folder}
        </small>
      )}
    </Button>
  )
})

export const Library = ({
  createButton,
  book,
  group,
  query,
  selected,
  locked,
  start,
  choose,
  search,
  items,
  open
}: Props) => {
  const groups = [
    { value: 'all', label: 'All notes', Icon: Notes },
    { value: 'pinned', label: 'Pinned', Icon: Pin },
    { value: 'trash', label: 'Trash', Icon: TrashBinMinimalistic },
    ...folders(book).map(label => ({
      value: 'folder/' + label,
      label,
      Icon: Folder
    }))
  ]
  return (
    <>
      <aside className="vn-sidebar">
        <h1>
          <span className="vn-mark">
            <Notebook size={23} />
          </span>
          Vezham Notes
        </h1>
        <Button
          ref={createButton}
          className="vn-accent vn-create"
          isDisabled={locked}
          onPress={start}>
          <Add size={19} />
          New note
        </Button>
        <nav aria-label="Library">
          {groups.map(({ value, label, Icon }) => (
            <Button
              key={value}
              aria-pressed={group === value}
              className="vn-group"
              variant="ghost"
              isDisabled={locked}
              onPress={() => choose(value)}>
              <Icon size={18} />
              <span>{label}</span>
              <span className="vn-badge">
                {matches(book, '', value).length}
              </span>
            </Button>
          ))}
        </nav>
        <p className="vn-device">Saved on this device</p>
      </aside>
      <section className="vn-shelf" aria-label="Notes">
        <h2>{groups.find(g => g.value === group)?.label ?? 'All notes'}</h2>
        <div className="vn-search">
          <Magnifier size={18} />
          <Input
            type="search"
            value={query}
            disabled={locked}
            placeholder="Search notes"
            aria-label="Search notes"
            onChange={event => search(event.target.value)}
          />
        </div>
        <div className="vn-entries">
          {items.map(item => (
            <Entry
              key={item.id}
              item={item}
              selected={selected === item.id}
              locked={locked}
              open={open}
            />
          ))}
          {!items.length && (
            <p className="vn-hint">
              {query ? 'No matching notes.' : 'No notes here yet.'}
            </p>
          )}
        </div>
      </section>
    </>
  )
}
