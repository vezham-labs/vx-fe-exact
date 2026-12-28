import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { database, fresh, run, state } from '../tools/notebook.mjs'

const client = (app, release, launches) => {
  execFileSync('codesign', ['--verify', '--deep', '--strict', app])
  const property = name =>
    execFileSync(
      'plutil',
      ['-extract', name, 'raw', '-o', '-', join(app, 'Contents/Info.plist')],
      { encoding: 'utf8' }
    ).trim()
  assert.equal(property('CFBundleIdentifier'), 'app.vezham.notes.exact3')
  assert.equal(property('CFBundleExecutable'), 'VezhamNotes')
  const binary = join(app, 'Contents/MacOS', 'VezhamNotes')
  return (store, label, actions, present, unavailable = false) => {
    const dir = mkdtempSync(join(store.home, label + '-'))
    const path = join(dir, 'probe.json')
    const ready = unavailable ? 'wait-for:count:15000' : 'wait-for:ready:15000'
    const steps = [ready, ...actions, 'wait:300', ready]
    execFileSync(
      binary,
      [
        '--exact-background',
        '--exact-settings-dir',
        join(dir, 'settings'),
        '--exact-probe',
        path,
        '--exact-exit-after-probe',
        '--exact-snapshot-png',
        join(dir, 'view.png'),
        '--exact-script',
        steps.join(';')
      ],
      {
        timeout: 60000,
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          TMPDIR: dir,
          VX_NOTES_DATABASE: store.file,
          EXACT_FEEDBACK: '0'
        }
      }
    )
    const report = JSON.parse(readFileSync(path, 'utf8'))
    assert.deepEqual(report.script.missed, [])
    assert.equal(report.script.steps, steps.length)
    // vx-bot/NOTE: The offline release plan omits the development transport probe.
    if (release) assert(!Object.hasOwn(report, 'transport'))
    else assert.deepEqual(report.transport.violations, [])
    const displayed = new Set(report.texts)
    for (const text of present)
      assert(displayed.has(text), label + ': ' + JSON.stringify(report.texts))
    launches.push({ label, steps: report.script.steps })
    console.log('PASS AppKit', label, steps.length, 'steps')
    return report
  }
}
const seed = async store => {
  await run(store, undefined, async ({ tap, type, props }) => {
    await tap('new')
    await type('title', 'Schedule')
    await type('folder', 'Travel')
    await type('body', 'Original')
    await tap('save')
    assert.equal((await props('title-1')).text, 'Schedule')
  })
  const original = state(store, 0)
  assert.equal(original.revision, 1)
  assert.equal(original.items.length, 1)
  return original
}
const edit = ['press:edit-1', 'wait-for:body:12000']
const recovery = async (root, start) => {
  const source = fresh(root)
  const candidate = fresh(root)
  const before = await seed(source)
  const checkpoint = database(
    source,
    db => db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(),
    true
  )
  assert.equal(checkpoint.busy, 0)
  const bytes = readFileSync(source.file)
  copyFileSync(source.file, candidate.file)
  start(candidate, 'read-only', [], ['Schedule', 'Original'])
  assert.deepEqual(state(candidate, 0), before)
  const compact = start(
    candidate,
    'compact',
    [
      ...edit,
      'resize:390:640',
      'type:body:Draft text',
      'press:preview',
      'wait-for:formatted:12000'
    ],
    ['Draft text', 'Write']
  )
  assert(!compact.texts.includes('All notes'))
  assert.deepEqual(state(candidate, 0), before)
  // vx-bot/NOTE: A rejected first save must roll back the revision column and user_version in the same transaction.
  const interrupted = fresh(root)
  copyFileSync(source.file, interrupted.file)
  skipWrite(interrupted)
  rejectedDraft(start, interrupted, 'first-save')
  assert.deepEqual(state(interrupted, 0), before)
  const body = 'Saved offline'
  start(
    candidate,
    'upgrade',
    [...edit, 'type:body:' + body, 'press:save', 'wait-for:body-1:15000'],
    [body]
  )
  const current = state(candidate, 1)
  assert.deepEqual(current, {
    revision: 2,
    items: [{ ...before.items[0], version: 2, body }]
  })
  await run(candidate, undefined, async ({ props, tap }) => {
    assert.equal((await props('body-1')).text, body)
    await tap('pin-1')
  })
  const restored = state(candidate, 1)
  assert.deepEqual(restored, {
    revision: 3,
    items: [{ ...current.items[0], version: 3, pinned: true }]
  })
  start(
    candidate,
    'resume',
    ['press:pinned', 'wait-for:edit-1:12000'],
    ['Unpin', body]
  )
  assert.deepEqual(state(candidate, 1), restored)
  assert.deepEqual(readFileSync(source.file), bytes)
  console.log(
    'PASS legacy rollback, follow-up edit and untouched SQLite source'
  )
  skipWrite(candidate)
  rejectedDraft(start, candidate, 'skipped')
  assert.deepEqual(state(candidate, 1), restored)
  database(candidate, db => db.exec('PRAGMA user_version=2'), true)
  unavailable(start, candidate, 'future')
}

const skipWrite = store =>
  database(
    store,
    db =>
      db.exec(
        'CREATE TRIGGER busy BEFORE UPDATE ON notebook BEGIN SELECT RAISE(IGNORE); END'
      ),
    true
  )

const rejectedDraft = (start, store, label) =>
  start(
    store,
    label,
    [...edit, 'type:body:Unsaved draft', 'press:save', 'wait-for:status:12000'],
    ['Could not save. Check the latest notes and try again.', 'Unsaved draft']
  )

const unavailable = (start, store, label) => {
  const original = readFileSync(store.file)
  const report = start(
    store,
    label,
    [],
    ['Cannot open local notes. Check storage and the app version.'],
    true
  )
  assert(!report.texts.includes('No notes here yet.'))
  assert.deepEqual(readFileSync(store.file), original)
}
const incompatible = (root, start, label, sql) => {
  const store = fresh(root)
  database(store, db => db.exec(sql), true)
  unavailable(start, store, label)
}

export const macTest = async (app, { release = false } = {}) => {
  const launches = []
  const start = client(app, release, launches)
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-notes-mac-')))
  try {
    await recovery(root, start)
    incompatible(
      root,
      start,
      'foreign',
      "CREATE TABLE sqliteDrafts (body TEXT); INSERT INTO sqliteDrafts VALUES ('Original')"
    )
    incompatible(
      root,
      start,
      'ordinary-revision',
      'CREATE TABLE notebook (id INTEGER PRIMARY KEY, body TEXT NOT NULL, revision INTEGER); PRAGMA user_version=1'
    )
    const other = fresh(root)
    start(
      other,
      'create',
      [
        'press:new',
        'wait-for:title:12000',
        'type:title:New note',
        'type:body:Fresh',
        'press:save',
        'wait-for:edit-1:12000'
      ],
      ['Fresh']
    )
    assert.equal(state(other, 1).revision, 1)
    start(
      other,
      'trash',
      ['press:trash-1', 'wait-for:empty:12000'],
      ['0 notes']
    )
    assert.equal(state(other, 1).items[0].trashed, true)
    start(
      other,
      'restore',
      [
        'press:trash',
        'wait-for:restore-1:12000',
        'press:restore-1',
        'wait-for:empty:12000',
        'press:all',
        'wait-for:edit-1:12000'
      ],
      ['1 note', 'Fresh']
    )
    assert.equal(state(other, 1).items[0].trashed, false)
    return launches
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
