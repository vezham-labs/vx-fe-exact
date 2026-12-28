import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  linkSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { recoverInterrupted } from './interrupted.mjs'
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

test('rollback rejects a nullable body even on a marked strict store', t => {
  const { current, restore, dir } = files(t)
  const db = new DatabaseSync(current)
  try {
    db.exec(
      'PRAGMA application_id=1448621107; PRAGMA user_version=2; CREATE TABLE snapshots(id TEXT PRIMARY KEY, body TEXT, scope_key TEXT AS (id)) STRICT'
    )
  } finally {
    db.close()
  }
  const original = readFileSync(current)
  assert.throws(
    () => migrate(current, restore, 'rollback'),
    /column constraints/
  )
  assert.deepEqual(readFileSync(current), original)
  assert.deepEqual(readdirSync(dir), ['candidate'])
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

for (const [version, direction] of [
  [1, 'upgrade'],
  [2, 'rollback']
]) {
  test(
    direction + ' refuses a pending write and picks up the final commit',
    t => {
      const { dir, legacy, current } = files(t)
      const row = entry('Pending')
      writeDatabase(legacy, [row], version)
      const writer = new DatabaseSync(legacy)
      try {
        writer.exec(
          "BEGIN IMMEDIATE; UPDATE snapshots SET body=json_set(body,'$.cursor', 10)"
        )
        const journal = readFileSync(legacy + '-journal')
        assert.throws(
          () => migrate(legacy, current, direction),
          /Source has SQLite sidecar/
        )
        assert.deepEqual(readFileSync(legacy + '-journal'), journal)
        assert.throws(() => statSync(current), { code: 'ENOENT' })
        writer.exec('COMMIT')
      } finally {
        writer.close()
      }
      const latest = { ...validate(row), cursor: 10 }
      const result = migrate(legacy, current, direction)
      assert.deepEqual(validate(result.entries[0]), latest)
      assert.deepEqual(readdirSync(dir).sort(), ['candidate', 'legacy'])
    }
  )
}

test('reject a live WAL and read a closed WAL-mode database without leaving sidecars', t => {
  const { dir, legacy, current, restore } = files(t)
  const row = entry('WAL')
  writeDatabase(legacy, [row], 0)
  const db = new DatabaseSync(legacy)
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; UPDATE snapshots SET body=json_set(body,'$.cursor', 11)"
    )
    const wal = readFileSync(legacy + '-wal')
    assert.throws(
      () => migrate(legacy, current, 'upgrade'),
      /Source has SQLite sidecar/
    )
    assert.deepEqual(readFileSync(legacy + '-wal'), wal)
  } finally {
    db.close()
  }
  const source = readFileSync(legacy)
  const result = migrate(legacy, current, 'upgrade')
  assert.deepEqual(validate(result.entries[0]), {
    ...validate(row),
    cursor: 11
  })
  assert.deepEqual(readFileSync(legacy), source)
  assert.deepEqual(readdirSync(dir).sort(), ['candidate', 'legacy'])
  writeFileSync(current + '-shm', 'orphan')
  assert.throws(
    () => migrate(current, restore, 'rollback'),
    /Source has SQLite sidecar/
  )
  assert.equal(readFileSync(current + '-shm', 'utf8'), 'orphan')
  assert.throws(() => statSync(restore), { code: 'ENOENT' })
})

test(
  'do not bypass the original database journals through a symbolic link',
  { skip: process.platform === 'win32' },
  t => {
    const { legacy, current, restore } = files(t)
    writeDatabase(legacy, [entry('A')], 0)
    symlinkSync(legacy, current)
    assert.throws(
      () => migrate(current, restore, 'upgrade'),
      /regular SQLite source/
    )
    assert.throws(() => statSync(restore), { code: 'ENOENT' })
  }
)

test('refuse a hard link that hides the open journal at the original path', t => {
  const { legacy, current, restore } = files(t)
  writeDatabase(legacy, [entry('A')], 0)
  linkSync(legacy, current)
  writeFileSync(legacy + '-journal', 'unrecovered')
  assert.throws(() => migrate(current, restore, 'upgrade'), /hard links/)
  assert.throws(() => statSync(restore), { code: 'ENOENT' })
})

test('a commit while the destination is being verified cancels publication', t => {
  const { dir, legacy, current } = files(t)
  writeDatabase(legacy, [entry('A')], 1)
  const close = DatabaseSync.prototype.close
  let changed = false
  // vx-bot/NOTE: Commit once after writing the temporary destination, without relying on timers.
  t.mock.method(DatabaseSync.prototype, 'close', function () {
    const partial = this.location().endsWith('.partial')
    close.call(this)
    if (!partial || changed) return
    changed = true
    const writer = new DatabaseSync(legacy)
    try {
      writer.exec("UPDATE snapshots SET body=json_set(body,'$.cursor', 12)")
    } finally {
      writer.close()
    }
  })
  assert.throws(() => migrate(legacy, current, 'upgrade'), /Source changed/)
  assert.equal(changed, true)
  assert.deepEqual(readdirSync(dir), ['legacy'])
  assert.equal(
    validate(migrate(legacy, current, 'upgrade').entries[0]).cursor,
    12
  )
})

test('recover stopped publication in both directions with conflicts, cursors and both private queues', t => {
  const { legacy, current, restore } = files(t)
  const entries = [entry('North'), entry('South')]
  writeDatabase(legacy, entries, 0)
  const before = readFileSync(legacy)
  recoverInterrupted(legacy, current, 'upgrade')
  const change = new DatabaseSync(current)
  try {
    change
      .prepare(
        "UPDATE snapshots SET body=json_set(body,'$.cursor', 10) WHERE id=?"
      )
      .run(entries[0].id)
  } finally {
    change.close()
  }
  const latest = readDatabase(current)
  const restored = recoverInterrupted(current, restore, 'rollback')
  assert.deepEqual(restored.entries, latest.entries)
  assert.equal(validate(restored.entries[0]).cursor, 10)
  assert.deepEqual(
    validate(restored.entries[0]).queue,
    validate(entries[0]).queue
  )
  assert.deepEqual(readFileSync(legacy), before)
  assert.throws(
    () => migrate(current + '.interrupted', restore, 'rollback'),
    /hard links/
  )
})

test('recovery requires exactly two names for the same published file and preserves existing destinations', t => {
  const { legacy, current, restore } = files(t)
  const rows = [entry('North')]
  const partial = current + '.' + randomUUID() + '.partial'
  writeDatabase(current, rows)
  const recover = () => migrate(current, restore, 'recover')
  assert.throws(recover, /two links/)
  linkSync(current, legacy)
  writeDatabase(partial, rows)
  assert.throws(recover, /publication link/)
  rmSync(partial)
  linkSync(current, partial)
  assert.throws(recover, /two links/)
  rmSync(legacy)
  writeFileSync(restore, 'keep this file')
  assert.throws(recover, { code: 'EEXIST' })
  assert.equal(readFileSync(restore, 'utf8'), 'keep this file')
  assert.equal(statSync(partial).nlink, 2)
})

test('a journal at either publication name prevents recovery and stays intact', t => {
  const { current, restore } = files(t)
  writeDatabase(current, [entry('North')])
  const partial = current + '.' + randomUUID() + '.partial'
  linkSync(current, partial)
  for (const name of [current, partial]) {
    for (const suffix of ['-journal', '-shm', '-wal']) {
      writeFileSync(name + suffix, 'pending')
      assert.throws(() => migrate(current, restore, 'recover'), /sidecar/)
      assert.equal(readFileSync(name + suffix, 'utf8'), 'pending')
      assert.throws(() => statSync(restore), { code: 'ENOENT' })
      rmSync(name + suffix)
    }
  }
  assert.equal(migrate(current, restore, 'recover').version, 2)
})

test('a live transaction through the temporary name blocks recovery until its latest commit', t => {
  const { current, restore } = files(t)
  const row = entry('North')
  writeDatabase(current, [row])
  const partial = current + '.' + randomUUID() + '.partial'
  linkSync(current, partial)
  const writer = new DatabaseSync(partial)
  try {
    writer.exec(
      "BEGIN IMMEDIATE; UPDATE snapshots SET body=json_set(body,'$.cursor', 11)"
    )
    const journal = readFileSync(partial + '-journal')
    assert.throws(
      () => migrate(current, restore, 'recover'),
      /Publication link has SQLite sidecar/
    )
    assert.deepEqual(readFileSync(partial + '-journal'), journal)
    assert.throws(() => statSync(restore), { code: 'ENOENT' })
    writer.exec('COMMIT')
  } finally {
    writer.close()
  }
  const copy = migrate(current, restore, 'recover')
  assert.deepEqual(validate(copy.entries[0]), { ...validate(row), cursor: 11 })
})

test('stop recovery if a writer opens the other name during verification', t => {
  const { current, restore } = files(t)
  writeDatabase(current, [entry('North')])
  const partial = current + '.' + randomUUID() + '.partial'
  linkSync(current, partial)
  const close = DatabaseSync.prototype.close
  t.mock.method(DatabaseSync.prototype, 'close', function () {
    const writing = this.location().endsWith('.partial')
    close.call(this)
    if (writing) writeFileSync(partial + '-wal', 'unrecovered')
  })
  assert.throws(() => migrate(current, restore, 'recover'), /sidecar/)
  assert.throws(() => statSync(restore), { code: 'ENOENT' })
  assert.equal(readFileSync(partial + '-wal', 'utf8'), 'unrecovered')
})
