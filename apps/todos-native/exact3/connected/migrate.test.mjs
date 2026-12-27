import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { checkPrivateView } from './legacy.mjs'
import { migrate, readDatabase, validate, writeDatabase } from './migrate.mjs'

const entry = workspaceId => {
  const scope = { workspaceId, accountId: 'owner' }
  const id = JSON.stringify([scope.accountId, workspaceId])
  const row = {
    resource_id: randomUUID(),
    title: 'Draft 🐘',
    done: false,
    deleted: false,
    version: 2,
    client_created_at: '2026-01-01T00:00:00Z'
  }
  const first = {
    ...row,
    operation_id: randomUUID(),
    base_version: 1,
    deleted: true
  }
  const task = randomUUID()
  const pending = {
    ...row,
    resource_id: task,
    version: 1,
    operation_id: randomUUID(),
    base_version: 0
  }
  const edits = [
    first,
    pending,
    {
      ...pending,
      version: 2,
      base_version: 1,
      done: true,
      operation_id: randomUUID()
    }
  ]
  return {
    id,
    body: JSON.stringify({
      scope,
      rows: { [row.resource_id]: { row } },
      queue: edits,
      blocked: { [row.resource_id]: 409 },
      cursor: 9
    })
  }
}

const files = t => {
  const dir = mkdtempSync(join(tmpdir(), 'todo-migration-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return {
    dir,
    legacy: join(dir, 'legacy'),
    current: join(dir, 'candidate'),
    restore: join(dir, 'restore')
  }
}

for (const version of [0, 1]) {
  test(
    'preserve two scopes, blocked deletion, ordered queue and cursor from schema ' +
      version,
    t => {
      const { legacy, current, restore } = files(t)
      const entries = [entry('A'), entry('B')]
      writeDatabase(legacy, entries, version)
      const original = readFileSync(legacy)
      assert.deepEqual(migrate(legacy, current, 'upgrade'), {
        version: 2,
        entries
      })
      const db = new DatabaseSync(current)
      const next = validate(entries[0])
      next.cursor++
      entries[0].body = JSON.stringify(next)
      try {
        db.prepare('UPDATE snapshots SET body=? WHERE id=?').run(
          entries[0].body,
          entries[0].id
        )
        assert.throws(
          () => db.exec("UPDATE snapshots SET id='different'"),
          /constraint/i
        )
      } finally {
        db.close()
      }
      assert.deepEqual(migrate(current, restore, 'rollback'), {
        version: 1,
        entries
      })
      assert.deepEqual(readFileSync(legacy), original)
      assert.throws(() => migrate(legacy, current, 'upgrade'), /EEXIST/)
      assert.deepEqual(readDatabase(current).entries, entries)
      assert.throws(() => migrate(current, legacy, 'upgrade'), /legacy/)
    }
  )
}

test('a malformed source or unknown version leaves no destination', t => {
  const { dir, legacy, current } = files(t)
  writeDatabase(legacy, [entry('A')], 0)
  const db = new DatabaseSync(legacy)
  try {
    db.exec("UPDATE snapshots SET id='other'")
    assert.throws(() => migrate(legacy, current, 'upgrade'), /Scope mismatch/)
    db.exec('PRAGMA user_version=3')
    assert.throws(() => migrate(legacy, current, 'upgrade'), /Unsupported/)
  } finally {
    db.close()
  }
  assert.deepEqual(readdirSync(dir), ['legacy'])
})

test('a second insert failure publishes no partial file', t => {
  const { dir, current } = files(t)
  const item = entry('A')
  assert.throws(() => writeDatabase(current, [item, item]), /UNIQUE/)
  assert.deepEqual(readdirSync(dir), [])
})
test('refuse malformed payloads without dropping a failed operation', () => {
  const item = entry('A')
  for (const change of [
    x => x.queue.reverse(),
    x => {
      x.queue[1].operation_id = x.queue[0].operation_id
    },
    x => {
      x.blocked[randomUUID()] = 409
    },
    x => {
      x.cursor = -1
    },
    x => {
      x.scope.accountId = 'different'
    },
    x => {
      x.queue[0].title = ' '
    },
    x => {
      x.queue[1].resource_id = 'invalid'
    }
  ]) {
    const value = validate(item)
    change(value)
    assert.throws(() => validate({ ...item, body: JSON.stringify(value) }))
  }
})

test('require private data and reject visible confirmed or pending titles on rollback', () => {
  const row = entry('North')
  const state = validate(row)
  const confirmed = 'A.* [private] "task"'
  Object.values(state.rows)[0].row.title = confirmed
  const entries = [{ ...row, body: JSON.stringify(state) }]
  const screen = text => [{ props: { label: 'Task ' + text } }]
  assert.throws(() => checkPrivateView([], []), /did not exercise/)
  assert.throws(
    () => checkPrivateView(entries, screen(confirmed)),
    /Private task/
  )
  assert.throws(
    () => checkPrivateView(entries, screen('Draft 🐘')),
    /Private task/
  )
  checkPrivateView(entries, screen('A shared task'))
})

test('protect scoped data and refuse orphaned journals in either direction', t => {
  const { legacy, current, restore } = files(t)
  writeDatabase(legacy, [entry('North')], 0)
  writeFileSync(current + '-wal', 'unrelated')
  assert.throws(() => migrate(legacy, current, 'upgrade'), /sidecar/)
  assert.equal(readFileSync(current + '-wal', 'utf8'), 'unrelated')
  rmSync(current + '-wal')
  migrate(legacy, current, 'upgrade')
  if (process.platform !== 'win32')
    assert.equal(statSync(current).mode & 0o777, 0o600)
  writeFileSync(restore + '-journal', 'old')
  assert.throws(() => migrate(current, restore, 'rollback'), /sidecar/)
  assert.throws(() => statSync(restore), { code: 'ENOENT' })
  rmSync(restore + '-journal')
  migrate(current, restore, 'rollback')
  if (process.platform !== 'win32')
    assert.equal(statSync(restore).mode & 0o777, 0o600)
})

test('refuse invalid UTF-8 instead of silently replacing part of a title', t => {
  const { legacy, current, dir } = files(t)
  const item = entry('North')
  writeDatabase(legacy, [item], 0)
  const bytes = Buffer.from(item.body)
  const offset = bytes.indexOf('Draft')
  assert(offset > 0)
  bytes[offset] = 255
  const db = new DatabaseSync(legacy)
  try {
    db.prepare('UPDATE snapshots SET body=CAST(? AS TEXT)').run(bytes)
  } finally {
    db.close()
  }
  const original = readFileSync(legacy)
  assert.throws(() => migrate(legacy, current, 'upgrade'), /encoding/)
  assert.deepEqual(readFileSync(legacy), original)
  assert.deepEqual(readdirSync(dir), ['legacy'])
})

test('reject schema markers on non-strict tables and mismatched generated keys', t => {
  const { legacy, current, restore } = files(t)
  writeDatabase(legacy, [entry('North')], 1)
  const db = new DatabaseSync(legacy)
  try {
    db.exec('PRAGMA application_id=1448621107; PRAGMA user_version=2')
    assert.throws(() => migrate(legacy, restore, 'rollback'), /strict Todos/)
    db.exec(
      "PRAGMA application_id=0; PRAGMA user_version=1; ALTER TABLE snapshots DROP COLUMN scope_key; ALTER TABLE snapshots ADD COLUMN scope_key TEXT GENERATED ALWAYS AS ('wrong') VIRTUAL"
    )
    assert.throws(() => migrate(legacy, current, 'upgrade'), /generated scope/)
  } finally {
    db.close()
  }
})

test('refuse unrelated user tables with names that resemble SQLite internals', t => {
  const { dir, legacy, current, restore } = files(t)
  for (const [source, version, direction] of [
    [legacy, 1, 'upgrade'],
    [current, 2, 'rollback']
  ]) {
    writeDatabase(source, [entry('North')], version)
    const db = new DatabaseSync(source)
    try {
      db.exec(
        "CREATE TABLE sqliteDrafts(title TEXT); INSERT INTO sqliteDrafts VALUES('Keep me')"
      )
    } finally {
      db.close()
    }
    const before = readFileSync(source)
    assert.throws(
      () => migrate(source, restore, direction),
      /Unexpected database objects/
    )
    assert.deepEqual(readFileSync(source), before)
    assert.throws(() => statSync(restore), { code: 'ENOENT' })
  }
  assert.deepEqual(readdirSync(dir).sort(), ['candidate', 'legacy'])
})
