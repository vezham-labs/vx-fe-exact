import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { control, id, session } from './mac-host.mjs'

export const fresh = root => {
  const home = mkdtempSync(join(root, 'home-'))
  const dir = join(home, 'Library/Caches/exact', id, 'agent/bench/data')
  mkdirSync(dir, { recursive: true })
  return { home, file: join(dir, 'notes.db') }
}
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

export const run = (store, plan, test) =>
  session(store.home, plan, async ask => {
    const settle = async () =>
      assert.equal((await ask({ op: 'clock', data: true })).settled, true)
    const tree = async () => (await ask({ op: 'tree' })).nodes
    const props = async key => control(await tree(), key).props
    const tap = async key => {
      await ask({ op: 'tap', id: control(await tree(), key).id })
      await settle()
    }
    const type = async (key, text) =>
      ask({ op: 'type', id: control(await tree(), key).id, text })
    assert.equal((await ask()).ready, true)
    await settle()
    await test({ tap, type, props, tree })
    return {}
  })
