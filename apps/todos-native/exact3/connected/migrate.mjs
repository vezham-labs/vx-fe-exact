import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  copyFileSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  openSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { readTodoSnapshot } from '../../../../packages/vx/products/todos/src/connected.ts'

const application = 1448621107

// vx-bot/NOTE: Validate the same bytes as the running clients, then bind the row to its canonical SQLite key.
export const validate = ({ id, body }) => {
  assert(typeof body === 'string' && body.trim(), 'Missing snapshot')
  const value = JSON.parse(body)
  const state = readTodoSnapshot(value, value?.scope)
  const { accountId, workspaceId } = state.scope
  assert.equal(id, JSON.stringify([accountId, workspaceId]), 'Scope mismatch')
  return state
}

const versionOf = db => db.prepare('PRAGMA user_version').get().user_version
const inspect = db => {
  const version = versionOf(db)
  assert([0, 1, 2].includes(version), 'Unsupported Todos schema')
  assert.equal(
    db.prepare('PRAGMA application_id').get().application_id,
    version === 2 ? application : 0,
    'Wrong database'
  )
  assert.deepEqual(
    db
      .prepare(
        "SELECT type,name FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name"
      )
      .all()
      .map(x => [x.type, x.name]),
    [['table', 'snapshots']],
    'Unexpected database objects'
  )
  const info = db.prepare('PRAGMA table_xinfo(snapshots)').all()
  const columns = info.map(c => [c.name, c.type, c.pk, c.hidden])
  assert.deepEqual(
    columns,
    [
      ['id', 'TEXT', 1, 0],
      ['body', 'TEXT', 0, 0],
      ...(version ? [['scope_key', 'TEXT', 0, 2]] : [])
    ],
    'Unsupported columns'
  )
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  if (version === 2) {
    assert.equal(
      db
        .prepare(
          "SELECT strict FROM pragma_table_list WHERE schema = 'main' AND name = 'snapshots'"
        )
        .get().strict,
      1,
      'Expected a strict Todos table'
    )
    assert.deepEqual(
      info.map(c => c.notnull),
      [1, 1, 0],
      'Unsupported column constraints'
    )
  }
  if (version)
    assert.equal(
      db
        .prepare(
          'SELECT count(*) AS n FROM snapshots WHERE id IS NOT scope_key'
        )
        .get().n,
      0,
      'Unexpected generated scope key'
    )
  // vx-bot/NOTE: Node replaces invalid UTF-8 in TEXT. Check the SQLite bytes before accepting a decoded title.
  assert.equal(
    db.prepare('PRAGMA encoding').get().encoding,
    'UTF-8',
    'Unsupported database encoding'
  )
  const entries = []
  const rows = db.prepare(
    'SELECT id,body,CAST(id AS BLOB) AS keyBytes,CAST(body AS BLOB) AS bodyBytes FROM snapshots ORDER BY id'
  )
  for (const { id, body, keyBytes, bodyBytes } of rows.iterate()) {
    assert(
      typeof id === 'string' &&
        typeof body === 'string' &&
        Buffer.from(id).equals(keyBytes) &&
        Buffer.from(body).equals(bodyBytes),
      'Invalid snapshot text encoding'
    )
    const row = { id, body }
    validate(row)
    entries.push(row)
  }
  return { version, entries }
}

export const readDatabase = path => {
  const db = new DatabaseSync(path, { readOnly: true, allowExtension: false })
  try {
    db.exec('PRAGMA trusted_schema=OFF;BEGIN')
    return inspect(db)
  } finally {
    db.close()
  }
}

const schema = `CREATE TABLE snapshots (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  scope_key TEXT GENERATED ALWAYS AS (
    json_array(json_extract(body,'$.scope.accountId'),json_extract(body,'$.scope.workspaceId'))
  ) VIRTUAL CHECK (
    json_valid(body) AND id IS scope_key AND
    json_type(body,'$.scope.accountId') IS 'text' AND
    json_type(body,'$.scope.workspaceId') IS 'text' AND
    length(trim(json_extract(body,'$.scope.accountId'))) > 0 AND
    length(trim(json_extract(body,'$.scope.workspaceId'))) > 0
  )
)`

const cleanPath = (path, role) => {
  for (const suffix of ['-journal', '-wal', '-shm'])
    assert(
      !lstatSync(path + suffix, { throwIfNoEntry: false }),
      role +
        ' has SQLite sidecar files. Close the clients and recover the store before retrying.'
    )
}

// vx-bot/NOTE: A read-only connection can see the previous commit during a write. Check the closed source again immediately before publishing.
const identity = path => {
  cleanPath(path, 'Source')
  const info = lstatSync(path, { bigint: true })
  assert(info.isFile(), 'Use a regular SQLite source file')
  assert.equal(info.nlink, 1n, 'Use a SQLite source without hard links')
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs]
}

// vx-bot/NOTE: Publish only a complete, checked copy. linkSync cannot replace an existing store.
const publish = (path, entries, version, verifySource) => {
  assert([0, 1, 2].includes(version))
  assert(Array.isArray(entries))
  for (const row of entries) validate(row)
  cleanPath(path, 'Destination')
  const temp = path + '.' + randomUUID() + '.partial'
  closeSync(openSync(temp, 'wx', 0o600))
  try {
    const db = new DatabaseSync(temp)
    try {
      db.exec('BEGIN IMMEDIATE')
      db.exec(
        version === 0
          ? 'CREATE TABLE snapshots (id TEXT PRIMARY KEY,body TEXT NOT NULL)'
          : schema + (version === 2 ? ' STRICT' : '')
      )
      if (version === 2) db.exec('PRAGMA application_id=' + application)
      db.exec('PRAGMA user_version=' + version)
      const put = db.prepare('INSERT INTO snapshots(id,body) VALUES(?,?)')
      for (const { id, body } of entries) put.run(id, body)
      db.exec('COMMIT')
    } finally {
      db.close()
    }
    const result = readDatabase(temp)
    assert.equal(result.version, version)
    assert.deepEqual(
      new Map(result.entries.map(row => [row.id, row.body])),
      new Map(entries.map(row => [row.id, row.body]))
    )
    cleanPath(path, 'Destination')
    verifySource?.()
    linkSync(temp, path)
    return result
  } finally {
    rmSync(temp, { force: true })
  }
}

export const writeDatabase = (path, entries, version = 2) =>
  publish(path, entries, version)

// vx-bot/NOTE: Even a read-only SQLite connection can create WAL sidecars. Open a private snapshot so the original folder stays untouched.
const readClosed = (source, verify) => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-todos-source-'))
  try {
    const snapshot = join(dir, 'source.db')
    copyFileSync(
      source,
      snapshot,
      constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL
    )
    verify()
    return readDatabase(snapshot)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const migrate = (source, destination, direction) => {
  const before = identity(source)
  const verify = () =>
    assert.deepEqual(
      identity(source),
      before,
      'Source changed during migration'
    )
  const { version, entries } = readClosed(source, verify)
  if (direction === 'upgrade')
    assert(version === 0 || version === 1, 'Expected a legacy database')
  else {
    assert.equal(direction, 'rollback')
    assert.equal(version, 2, 'Expected an Exact 3 database')
  }
  return publish(destination, entries, direction === 'upgrade' ? 2 : 1, verify)
}

if (import.meta.main) {
  const [direction, source, destination] = process.argv.slice(2)
  assert(
    source && destination && ['upgrade', 'rollback'].includes(direction),
    'Use upgrade|rollback SOURCE NEW_FILE'
  )
  const { version, entries } = migrate(source, destination, direction)
  console.log(
    'Verified schema',
    version,
    'and',
    entries.length,
    'scoped snapshots'
  )
}
