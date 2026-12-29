import { type Ref, useCallback, useEffect, useRef, useState } from 'react'

import {
  AltArrowLeft,
  Notebook,
  PenNewSquare,
  Pin,
  Restart,
  TrashBinMinimalistic
} from '@vezham/icons-react'
import { Button } from '@vezham/react-v3'

import {
  type Change,
  type Draft,
  type Note,
  folders,
  matches,
  newNote
} from '@vx/notes'
import { IconAction } from '@vx/react'

import { Editor, Paper } from './editor'
import { Library } from './library'
import { useNotebook } from './use-notebook'

const Reader = ({
  note,
  editButton,
  edit,
  back,
  act,
  busy
}: {
  note: Note
  editButton: Ref<HTMLButtonElement>
  edit: () => void
  back: () => void
  act: (kind: 'pin' | 'trash' | 'restore') => void
  busy: boolean
}) => {
  return (
    <>
      <div className="vn-actions">
        <Button variant="ghost" className="vn-back" onPress={back}>
          <AltArrowLeft size={17} />
          Notes
        </Button>
        <span className="vn-spacer" />
        {note.trashed ? (
          <Button
            variant="secondary"
            isDisabled={busy}
            onPress={() => act('restore')}>
            <Restart size={18} />
            Restore
          </Button>
        ) : (
          <>
            <IconAction
              label={note.pinned ? 'Unpin' : 'Pin'}
              disabled={busy}
              run={() => act('pin')}>
              <Pin />
            </IconAction>
            <IconAction
              label="Move to Trash"
              disabled={busy}
              run={() => act('trash')}>
              <TrashBinMinimalistic />
            </IconAction>
            <Button
              ref={editButton}
              className="vn-accent"
              isDisabled={busy}
              onPress={edit}>
              <PenNewSquare size={17} />
              Edit
            </Button>
          </>
        )}
      </div>
      <div className="vn-sheet">
        {note.folder && <p className="vn-kicker">{note.folder}</p>}
        <h2>{note.title}</h2>
        <Paper body={note.body} />
      </div>
    </>
  )
}

const Welcome = ({ start }: { start: () => void }) => {
  return (
    <div className="vn-welcome">
      <div className="vn-notepaper" aria-hidden="true">
        <Notebook size={52} />
      </div>
      <h2>Room for an idea</h2>
      <p>Write a thought, sketch a plan or start a checklist.</p>
      <Button className="vn-accent" onPress={start}>
        <PenNewSquare size={18} />
        Write a note
      </Button>
    </div>
  )
}

const Home = () => {
  const { book, submit, notice, busy, refresh, clearNotice } = useNotebook()
  const [group, choose] = useState('all')
  const [query, search] = useState('')
  const [selected, open] = useState<number>()
  const [draft, edit] = useState<Draft>()
  const [reading, read] = useState(false)
  const openNote = useCallback((id: number) => {
    open(id)
    read(true)
  }, [])
  const createButton = useRef<HTMLButtonElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const returnTo = useRef<'create' | 'edit' | null>(null)
  useEffect(() => {
    if (busy || draft || !returnTo.current) return
    const target =
      returnTo.current === 'edit' ? editButton.current : createButton.current
    returnTo.current = null
    const button = target ?? createButton.current
    button?.focus()
  }, [busy, draft])
  if (!book)
    return (
      <div className="notes-loading">
        {notice ? (
          <>
            <p role="alert">{notice}</p>
            <Button onPress={refresh}>Retry</Button>
          </>
        ) : (
          'Opening notes…'
        )}
      </div>
    )
  const items = matches(book, query, group)
  const note = items.find(item => item.id === selected) ?? items[0]
  const start = () => {
    clearNotice()
    edit(newNote(group.startsWith('folder/') ? group.slice(7) : ''))
  }
  const changeGroup = (value: string) => {
    choose(value)
    search('')
    open(undefined)
    read(false)
  }
  const apply = async (command: Change) => {
    const result = await submit(command)
    if (!result?.saved) return
    if (command.kind === 'save') {
      returnTo.current = 'edit'
      changeGroup('all')
      edit(undefined)
      open(result.id)
      read(true)
    } else if (command.kind !== 'pin' || group === 'pinned') {
      read(false)
      open(undefined)
      if (
        !matches(result.book, '', group).length &&
        group.startsWith('folder/')
      )
        changeGroup('all')
    }
  }
  const stale =
    !!draft?.id &&
    !book.items.some(n => n.id === draft.id && n.version === draft.version)
  return (
    <div className="vx-notes" data-reading={!!draft || (reading && !!note)}>
      <Library
        createButton={createButton}
        book={book}
        items={items}
        group={group}
        query={query}
        search={search}
        choose={changeGroup}
        selected={note?.id}
        locked={!!draft || busy}
        start={start}
        open={openNote}
      />
      <section className="vn-page" aria-label="Note">
        {notice && <p role="alert">{notice}</p>}
        {draft ? (
          <Editor
            initial={draft}
            stale={stale}
            busy={busy}
            folders={folders(book)}
            save={value => void apply({ kind: 'save', draft: value })}
            cancel={() => {
              returnTo.current = draft.id ? 'edit' : 'create'
              edit(undefined)
              clearNotice()
            }}
          />
        ) : note ? (
          <Reader
            editButton={editButton}
            note={note}
            busy={busy}
            edit={() => edit(note)}
            back={() => read(false)}
            act={kind =>
              void apply({ kind, id: note.id, version: note.version })
            }
          />
        ) : (
          <Welcome start={start} />
        )}
      </section>
    </div>
  )
}

export default Home
