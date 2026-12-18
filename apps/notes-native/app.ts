import {
  type Change,
  type Notebook,
  board,
  change,
  emptyBook,
  restoreBook
} from '@vx/notes'

import type { Answer, Sources, Storage } from './app.contract.d.ts'

const path = 'app:/data/notes.db'
export const grants = 'sqlite.open ' + path

let tail: Promise<unknown> = Promise.resolve()
const access = <T>(
  storage: Storage,
  work: (book: Notebook) => { book: Notebook; value: T }
) => {
  const run = tail.then(async () => {
    const db = await storage.sqlite.open(path)
    try {
      await db.execute(
        'CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)'
      )
      const { rows } = await db.query('SELECT body FROM notebook WHERE id = 1')
      const current = rows.length
        ? restoreBook(JSON.parse(String(rows[0][0])))
        : emptyBook()
      const { book, value } = work(current)
      if (current !== book)
        await db.execute(
          'INSERT OR REPLACE INTO notebook(id, body) VALUES(1, ?)',
          [JSON.stringify(book)]
        )
      return value
    } finally {
      await db.close()
    }
  })
  tail = run.catch(() => undefined)
  return run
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
