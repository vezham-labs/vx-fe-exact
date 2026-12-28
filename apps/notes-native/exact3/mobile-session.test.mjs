import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  constants,
  copyFileSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import { rehearseNotes } from './mobile-session.mjs'

const dir = t => {
  const root = mkdtempSync(join(tmpdir(), 'vx-notebook-cases-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
const database = (file, fn) => {
  const db = new DatabaseSync(file)
  try {
    fn(db)
  } finally {
    db.close()
  }
}
const copy = ({ source, output }) =>
  copyFileSync(source, output, constants.COPYFILE_EXCL)
const act = request => {
  copy(request)
  const { name, output, body } = request
  if (name === 'opened' || name === 'refused') return
  database(output, db => {
    if (name === 'edited')
      db.exec(
        "ALTER TABLE notebook ADD COLUMN revision INTEGER GENERATED ALWAYS AS (json_extract(body,'$.revision')) VIRTUAL;PRAGMA user_version=1"
      )
    const row = db.prepare('SELECT body FROM notebook').get()
    const book = JSON.parse(row.body)
    book.revision++
    const note = book.items[0]
    note.version = book.revision
    if (name === 'edited') note.body = body
    else note.trashed = name === 'trashed'
    db.prepare('UPDATE notebook SET body=? WHERE id=1').run(
      JSON.stringify(book)
    )
  })
}

test('standalone Notes helper verifies the five named exports without a workspace or packages', async t => {
  const root = dir(t)
  const file = join(root, 'standalone.mjs')
  copyFileSync(join(import.meta.dirname, 'mobile-session.mjs'), file)
  const child = spawn(process.execPath, [file], {
    cwd: root,
    env: { TMPDIR: root },
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const exit = once(child, 'exit')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  try {
    for (const name of ['opened', 'edited', 'trashed', 'restored', 'refused']) {
      const request = JSON.parse((await lines.next()).value)
      assert.equal(request.name, name)
      act(request)
      child.stdin.write(name + '\n')
    }
    const result = JSON.parse((await lines.next()).value)
    assert.equal(result.verified, 'notes-sqlite-copies-only')
    assert.equal(result.revision, 5)
    assert.equal(Object.keys(result.sha256).length, 8)
    assert.equal(result.sha256.newer, result.sha256.refused)
    child.stdin.end()
    assert.equal((await exit)[0], 0)
  } finally {
    if (child.exitCode === null) child.kill()
  }
})

test('reject a stale export name before opening or replacing it', async t => {
  const root = dir(t)
  const existing = join(root, 'opened.sqlite')
  writeFileSync(existing, 'existing')
  await assert.rejects(
    rehearseNotes(root, () => assert.fail('unreachable')),
    /new checkpoint/
  )
  assert.equal(readFileSync(existing, 'utf8'), 'existing')
})

test('reject a link, a database with a journal or an export from another session', async t => {
  for (const suffix of ['-shm', '-wal', '-journal']) {
    await assert.rejects(
      rehearseNotes(dir(t), request => {
        copy(request)
        writeFileSync(request.output + suffix, '')
      }),
      /Close the SQLite store/
    )
  }
  for (const bind of [linkSync, symlinkSync]) {
    await assert.rejects(
      rehearseNotes(dir(t), ({ source, output }) => bind(source, output)),
      /standalone/
    )
  }
  const other = dir(t)
  await rehearseNotes(other, act)
  await assert.rejects(
    rehearseNotes(dir(t), request =>
      copy({ ...request, source: join(other, 'seed.sqlite') })
    ),
    /Journey/
  )
})

test('reject incompatible layouts and tables before accepting the legacy edit', async t => {
  for (const [sql, pattern] of [
    ['CREATE TABLE extra(body TEXT)', /objects/],
    ['ALTER TABLE notebook ADD COLUMN revision INTEGER', /layout/],
    ['PRAGMA user_version=3', /version/],
    ['PRAGMA application_id=42', /42/],
    ["UPDATE notebook SET body=CAST(X'FF' AS TEXT)", /encoded data/]
  ]) {
    await assert.rejects(
      rehearseNotes(dir(t), request => {
        copy(request)
        database(request.output, db => db.exec(sql))
      }),
      pattern
    )
  }
})

test('refuse missed edits, dropped pins, a rewritten newer database and changed originals', async t => {
  await assert.rejects(rehearseNotes(dir(t), copy), /schema version/)
  await assert.rejects(
    rehearseNotes(dir(t), request => {
      act(request)
      if (request.name === 'restored')
        database(request.output, db =>
          db.exec(
            "UPDATE notebook SET body=json_set(body,'$.items[0].pinned',json('false'))"
          )
        )
    }),
    /pinned/
  )
  await assert.rejects(
    rehearseNotes(dir(t), request => {
      act(request)
      if (request.name === 'refused')
        database(request.output, db => db.exec('PRAGMA user_version=2'))
    }),
    /changed a newer notebook/
  )
  const root = dir(t)
  await assert.rejects(
    rehearseNotes(root, request => {
      act(request)
      if (request.name === 'edited')
        writeFileSync(join(root, 'seed.sqlite'), 'changed')
    }),
    /Changed checkpoint seed/
  )
})
