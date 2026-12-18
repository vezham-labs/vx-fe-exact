import { type Change, type Notebook, board, change, emptyBook } from '@vx/notes'

import type { Answer, Sources, Storage } from './app.contract.d.ts'

// vx-bot/NOTE: Each Native Go session owns one disposable notebook.
export const grants = ''
let current = emptyBook()
const access = <T>(
  _storage: Storage,
  work: (book: Notebook) => { book: Notebook; value: T }
) => {
  const { book, value } = work(current)
  current = book
  return value
}
const update = (storage: Storage, command: Change) =>
  access(storage, current => {
    const { book, saved, message } = change(current, command)
    return { book, value: { saved, message } }
  })

const sources: Sources = {
  readNotes: ([query, group], _, storage) =>
    access(storage, book => ({ book, value: board(book, query, group) })),
  saveNote: ([id, version, title, body, folder], _, storage) =>
    update(storage, {
      kind: 'save',
      draft: { id, version, title, body, folder }
    }),
  changeNote: ([id, version, kind], _, storage) => {
    if (kind !== 'pin' && kind !== 'trash' && kind !== 'restore')
      throw new Error('Invalid change')
    return update(storage, { kind, id, version })
  }
}
export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native)
