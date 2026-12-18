import { useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

import {
  Checklist,
  Eye,
  Folder,
  PenNewSquare,
  TextBold,
  TextItalic
} from '@vezham/icons-react'
import { Button, Input, TextArea } from '@vezham/react-v3'

import type { Draft } from '@vx/notes'
import { IconAction } from '@vx/react'

export const Paper = ({ body }: { body: string }) => (
  <article className="vn-paper">
    <Markdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      disallowedElements={['img', 'a']}
      unwrapDisallowed>
      {body}
    </Markdown>
  </article>
)

interface Props {
  initial: Draft
  folders: string[]
  busy: boolean
  stale: boolean
  save: (value: Draft) => void
  cancel: () => void
}
export const Editor = ({
  initial,
  folders,
  busy,
  stale,
  save,
  cancel
}: Props) => {
  const [draft, set] = useState(initial)
  const [preview, show] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const format = (before: string, after: string) => {
    const input = field.current
    if (!input) return
    const { selectionStart: start, selectionEnd: end } = input
    const body =
      draft.body.slice(0, start) +
      before +
      draft.body.slice(start, end) +
      after +
      draft.body.slice(end)
    if (body.length > 32000) return
    set({ ...draft, body })
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + before.length, end + before.length)
    })
  }
  const submit = () => {
    if (draft.title.trim() && !busy)
      save(stale ? { ...draft, id: 0, version: 0 } : draft)
  }
  return (
    <form
      className="vn-editor"
      onSubmit={event => {
        event.preventDefault()
        submit()
      }}>
      <div className="vn-actions">
        <Button
          variant="ghost"
          type="button"
          isDisabled={busy}
          onPress={cancel}>
          Cancel
        </Button>
        <span className="vn-spacer" />
        <IconAction
          label={preview ? 'Write' : 'Preview'}
          run={() => show(!preview)}>
          {preview ? <PenNewSquare /> : <Eye />}
        </IconAction>
        <Button
          type="submit"
          className="vn-accent"
          isDisabled={busy || !draft.title.trim()}>
          {stale ? 'Save a copy' : 'Save'}
        </Button>
      </div>
      <div className="vn-sheet">
        {stale && (
          <p role="alert">
            This note changed in another tab. Save a copy to keep your draft.
          </p>
        )}
        <div className="vn-folder-field">
          <Folder size={17} />
          <Input
            aria-label="Folder"
            list="folders"
            placeholder="Add a folder"
            value={draft.folder}
            maxLength={60}
            onChange={e => set({ ...draft, folder: e.target.value })}
          />
        </div>
        <datalist id="folders">
          {folders.map(name => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Input
          className="vn-note-title"
          aria-label="Title"
          placeholder="Untitled note"
          value={draft.title}
          maxLength={160}
          onChange={e => set({ ...draft, title: e.target.value })}
        />
        {preview ? (
          <Paper body={draft.body} />
        ) : (
          <>
            <div className="vn-tools" role="group" aria-label="Formatting">
              <IconAction label="Bold" run={() => format('**', '**')}>
                <TextBold />
              </IconAction>
              <IconAction label="Italic" run={() => format('*', '*')}>
                <TextItalic />
              </IconAction>
              <IconAction label="Checklist" run={() => format('- [ ] ', '')}>
                <Checklist />
              </IconAction>
            </div>
            <TextArea
              onKeyDown={event => {
                if ((event.ctrlKey || event.metaKey) && event.key === 's') {
                  event.preventDefault()
                  submit()
                }
              }}
              ref={field}
              className="vn-writing"
              aria-label="Note body"
              value={draft.body}
              rows={12}
              maxLength={32000}
              placeholder="Start writing…"
              onChange={e => set({ ...draft, body: e.target.value })}
            />
          </>
        )}
      </div>
    </form>
  )
}
