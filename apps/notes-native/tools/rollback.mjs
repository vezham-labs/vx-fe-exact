import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bake } from './mac-host.mjs'
import { database, fresh, run, state } from './notebook.mjs'

const root = mkdtempSync(join(tmpdir(), 'vx-notes-recovery-'))
const restore = async plan => {
  const store = fresh(root)
  const text = 'Offline edit from the current client'
  await run(store, undefined, async ({ tap, type, props }) => {
    await tap('new')
    await type('title', 'Schedule')
    await type('folder', 'Travel')
    await type('body', 'Original')
    await tap('save')
    assert.equal((await props('title-1')).text, 'Schedule')
  })
  const old = state(store, 0)
  assert.equal(old.revision, 1)
  assert.equal(old.items.length, 1)
  console.log('PASS embedded Notes client created SQLite v0')
  await run(store, plan, async ({ tap, type, props }) => {
    await tap('edit-1')
    assert.equal((await props('body')).value, 'Original')
    await type('body', text)
    await tap('save')
    assert.equal((await props('body-1')).text, text)
  })
  const edit = state(store, 1)
  assert.deepEqual(edit, {
    revision: 2,
    items: [{ ...old.items[0], version: 2, body: text }]
  })
  console.log('PASS current Notes migrated to SQLite v1 and saved the edit')
  await run(store, undefined, async ({ tap, props }) => {
    assert.equal((await props('body-1')).text, text)
    await tap('pin-1')
  })
  const restored = state(store, 1)
  assert.deepEqual(restored, {
    revision: 3,
    items: [{ ...edit.items[0], pinned: true, version: 3 }]
  })
  console.log('PASS embedded client reopened and updated the note on v1')
  await run(store, plan, async ({ tap, props }) => {
    await tap('pinned')
    assert.equal((await props('body-1')).text, text)
  })
  assert.deepEqual(state(store, 1), restored)
  console.log(
    'PASS current client reopened the pinned note without another write'
  )
  // vx-bot/NOTE: Only a disposable, closed test store receives this simulated write failure.
  database(
    store,
    db =>
      db.exec(
        'CREATE TRIGGER busy BEFORE UPDATE ON notebook BEGIN SELECT RAISE(IGNORE); END'
      ),
    true
  )
  await run(store, plan, async ({ tap, type, props }) => {
    await tap('edit-1')
    await type('body', 'Unsaved draft')
    await tap('save')
    assert.match((await props('status')).text, /Could not save/)
    assert.equal((await props('body')).value, 'Unsaved draft')
  })
  assert.deepEqual(state(store, 1), restored)
  console.log(
    'PASS skipped SQLite write preserved the draft and original record'
  )
}

const reject = async (plan, version, book) => {
  const store = fresh(root)
  database(
    store,
    db => {
      db.exec(
        'CREATE TABLE notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL)'
      )
      db.prepare('INSERT INTO notebook(id,body) VALUES (1,?)').run(
        JSON.stringify(book)
      )
      if (version === 2) db.exec('PRAGMA user_version = 2')
    },
    true
  )
  await run(store, plan, async ({ props, tree }) => {
    assert.match((await props('count')).text, /Cannot open local notes/)
    assert(!(await tree()).some(n => n.props?.testId === 'empty'))
  })
  assert.deepEqual(state(store, version), book)
  console.log(
    'PASS incompatible SQLite v' +
      version +
      (book.schemaVersion ? ' future notebook' : ' store') +
      ' remained unchanged'
  )
}

try {
  const plan = bake(root)
  await restore(plan)
  await reject(plan, 0, { revision: -1, items: [] })
  await reject(plan, 0, { schemaVersion: 2, revision: 4, items: [] })
  await reject(plan, 2, { revision: 1, items: [], newFormat: true })
} finally {
  rmSync(root, { recursive: true, force: true })
}
