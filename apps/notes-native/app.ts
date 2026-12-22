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
      const schema = await db.query('PRAGMA user_version')
      const version = Number(schema.rows[0]?.[0])
      if (version === 0) {
        // vx-bot/NOTE: The original client still writes id and body after rollback.
        await db.transaction(
          [
            'CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)',
            `ALTER TABLE notebook ADD COLUMN revision INTEGER
          GENERATED ALWAYS AS (json_extract(body, '$.revision')) VIRTUAL
          CHECK (id = 1 AND json_type(body, '$.revision') IS 'integer'
            AND revision BETWEEN 0 AND 9007199254740991
            AND json_type(body, '$.items') IS 'array'
            AND (json_type(body, '$.schemaVersion') IS NULL
              OR (json_type(body, '$.schemaVersion') IS 'integer'
                AND json_extract(body, '$.schemaVersion') = 1)))`,
            'PRAGMA user_version = 1'
          ].map(sql => ({ sql }))
        )
      } else if (version !== 1) {
        throw new Error('Unsupported notebook database')
      }
      const { rows } = await db.query(
        'SELECT body, revision FROM notebook WHERE id = 1'
      )
      const current = rows.length
        ? restoreBook(JSON.parse(String(rows[0][0])))
        : emptyBook()
      const { book, value } = work(current)
      if (current !== book) {
        // vx-bot/NOTE: A second process can save between our read and write.
        const body = JSON.stringify(book)
        const result = rows.length
          ? await db.execute(
              'UPDATE notebook SET body = ? WHERE id = 1 AND revision = ?',
              [body, current.revision]
            )
          : await db.execute(
              'INSERT INTO notebook (id, body) VALUES (1, ?) ON CONFLICT(id) DO NOTHING',
              [body]
            )
        if (result.changes !== 1)
          throw new Error('Notebook changed before save')
      }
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
  }).catch(() => ({
    saved: false,
    message: 'Could not save. Check the latest notes and try again.'
  }))

const sources: Sources = {
  readNotes: ([query, group], _, storage) =>
    access(storage, book => ({ book, value: board(book, query, group) })).catch(
      () => ({
        available: false,
        items: [],
        folders: [],
        count: 'Cannot open local notes. Check storage and the app version.'
      })
    ),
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
