// vx-bot/NOTE: This single file runs on the lab Mac with Node 24. It checks closed lab copies, never a live app container.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'

export const notebookIdentity = file => {
  for (const suffix of ['-wal', '-shm', '-journal'])
    assert(
      !lstatSync(file + suffix, { throwIfNoEntry: false }),
      'Close the SQLite store before exporting'
    )
  const info = lstatSync(file, { bigint: true })
  assert(
    info.isFile() &&
      info.nlink === 1n &&
      info.size > 0n &&
      info.size <= 1048576n,
    'Expected a standalone lab notebook'
  )
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs]
}
export const readClosedNotebook = file => {
  const before = notebookIdentity(file)
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  )
  try {
    const info = fstatSync(fd, { bigint: true })
    assert.deepEqual(
      [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs],
      before
    )
    const bytes = readFileSync(fd)
    assert.equal(BigInt(bytes.length), info.size)
    assert.deepEqual(notebookIdentity(file), before)
    return bytes
  } finally {
    closeSync(fd)
  }
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const publish = (path, bytes) =>
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })

// vx-bot/NOTE: Open only a private copy, so SQLite cannot create a journal beside a supplied export.
const scratch = (bytes, action) => {
  const dir = mkdtempSync(join(tmpdir(), 'vx-notebook-check-'))
  const file = join(dir, 'copy.sqlite')
  try {
    publish(file, bytes)
    const db = new DatabaseSync(file, { allowExtension: false })
    try {
      db.exec('PRAGMA trusted_schema=OFF')
      action(db)
    } finally {
      db.close()
    }
    return readClosedNotebook(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const validate = (db, schema, book) => {
  const scalar = query => Object.values(db.prepare(query).get())[0]
  assert.equal(
    scalar('PRAGMA user_version'),
    schema,
    'Unexpected schema version'
  )
  assert.equal(scalar('PRAGMA application_id'), 0)
  assert.equal(scalar('PRAGMA encoding'), 'UTF-8')
  assert.deepEqual(
    db
      .prepare(
        "SELECT type,name FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'"
      )
      .all()
      .map(row => [row.type, row.name]),
    [['table', 'notebook']],
    'Unexpected database objects'
  )
  assert.deepEqual(
    db
      .prepare('PRAGMA table_xinfo(notebook)')
      .all()
      .map(row => [row.name, row.type, row.pk, row.notnull, row.hidden]),
    [
      ['id', 'INTEGER', 1, 0, 0],
      ['body', 'TEXT', 0, 1, 0],
      ...(schema ? [['revision', 'INTEGER', 0, 0, 2]] : [])
    ],
    'Unexpected notebook layout'
  )
  assert.equal(scalar('PRAGMA integrity_check'), 'ok')
  assert.equal(scalar('SELECT count(*) FROM notebook'), 1)
  const body = scalar(
    "SELECT CAST(body AS BLOB) FROM notebook WHERE id=1 AND typeof(body)='text'"
  )
  assert.deepEqual(
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)),
    book
  )
  if (schema)
    assert.equal(scalar('SELECT revision FROM notebook'), book.revision)
}

export const rehearseNotes = async (exchange, visit) => {
  const path = name => join(exchange, name + '.sqlite')
  const title = 'Journey ' + randomBytes(6).toString('hex')
  const body = 'Saved offline'
  const book = revision => ({
    revision,
    items: [
      {
        id: 1,
        version: revision,
        title,
        folder: 'Travel',
        body: revision === 1 ? 'Original' : body,
        pinned: revision >= 3,
        trashed: revision === 4
      }
    ]
  })
  const files = new Map()
  const remember = (name, bytes) => files.set(name, digest(bytes))
  const issue = (name, bytes) => {
    publish(path(name), bytes)
    remember(name, bytes)
  }
  const checkpoint = async (name, source, version, revision) => {
    assert(
      !lstatSync(path(name), { throwIfNoEntry: false }),
      'Use a new checkpoint file'
    )
    await visit({ name, source: path(source), output: path(name), title, body })
    const bytes = readClosedNotebook(path(name))
    scratch(bytes, db => validate(db, version, book(revision)))
    remember(name, bytes)
    return bytes
  }
  issue(
    'seed',
    scratch(Buffer.alloc(0), db => {
      db.exec(
        'CREATE TABLE notebook(id INTEGER PRIMARY KEY,body TEXT NOT NULL)'
      )
      db.prepare('INSERT INTO notebook(id,body) VALUES(1,?)').run(
        JSON.stringify(book(1))
      )
    })
  )
  await checkpoint('opened', 'seed', 0, 1)
  const edited = await checkpoint('edited', 'opened', 1, 2)

  // vx-bot/NOTE: Exercise the old two-column write on a copy. The virtual revision must follow, including after reopen.
  issue(
    'pinned',
    scratch(edited, db => {
      validate(db, 1, book(2))
      const updated = db
        .prepare('UPDATE notebook SET body=? WHERE id=1')
        .run(JSON.stringify(book(3)))
      assert.equal(updated.changes, 1)
      validate(db, 1, book(3))
    })
  )
  await checkpoint('trashed', 'pinned', 1, 4)
  const restored = await checkpoint('restored', 'trashed', 1, 5)
  const future = scratch(restored, db => db.exec('PRAGMA user_version=2'))
  issue('newer', future)
  const refused = await checkpoint('refused', 'newer', 2, 5)
  assert.equal(
    digest(refused),
    digest(future),
    'Client changed a newer notebook'
  )
  for (const [name, hash] of files)
    assert.equal(
      digest(readClosedNotebook(path(name))),
      hash,
      'Changed checkpoint ' + name
    )
  return {
    verified: 'notes-sqlite-copies-only',
    revision: 5,
    sha256: Object.fromEntries(files)
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const exchange = realpathSync(mkdtempSync(join(tmpdir(), 'vx-notes-copies-')))
  const input = createInterface({ input: process.stdin, terminal: false })
  const lines = input[Symbol.asyncIterator]()
  let step = 'seed'
  try {
    const result = await rehearseNotes(exchange, async request => {
      step = request.name
      console.log(JSON.stringify(request))
      const answer = await lines.next()
      assert(!answer.done && answer.value === step, 'Unexpected checkpoint')
    })
    console.log(JSON.stringify(result))
  } catch {
    console.error(
      'Stopped at ' +
        step +
        '. Check the closed copy and the expected action. No result recorded.'
    )
    process.exitCode = 1
  } finally {
    input.close()
    process.stdin.unref?.()
  }
}
