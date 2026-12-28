import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'

export const database = (store, work, writable = false) => {
  const db = new DatabaseSync(store.file, { readOnly: !writable })
  try {
    return work(db)
  } finally {
    db.close()
  }
}

export const state = (store, version) =>
  database(store, db => {
    assert.equal(
      db.prepare('PRAGMA integrity_check').get().integrity_check,
      'ok'
    )
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, version)
    assert.deepEqual(
      db
        .prepare('PRAGMA table_xinfo(notebook)')
        .all()
        .map(c => c.name),
      version === 1 ? ['id', 'body', 'revision'] : ['id', 'body']
    )
    const row = db.prepare('SELECT * FROM notebook WHERE id = 1').get()
    const book = JSON.parse(row.body)
    if (version === 1) assert.equal(row.revision, book.revision)
    return book
  })
