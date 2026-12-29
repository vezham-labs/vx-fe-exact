import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

import { duplicateOperation } from './damaged.mjs'
import { legacyMac } from './legacy.mjs'
import { migrate, readDatabase, validate } from './migrate.mjs'

const run = promisify(execFile)
const read = path => {
  const { version, entries } = readDatabase(path)
  assert.equal(version, 2)
  assert.equal(entries.length, 1)
  return validate(entries[0])
}

export const macBinary = app => {
  execFileSync('codesign', ['--verify', '--deep', '--strict', app])
  const property = name =>
    execFileSync(
      'plutil',
      ['-extract', name, 'raw', '-o', '-', join(app, 'Contents/Info.plist')],
      { encoding: 'utf8' }
    ).trim()
  assert.equal(
    property('CFBundleIdentifier'),
    'app.vezham.todos.exact3.connected'
  )
  assert.equal(property('CFBundleExecutable'), 'ConnectedTodos')
  return join(app, 'Contents/MacOS', 'ConnectedTodos')
}

export const driver = (app, folder, lab, releaseLog) => {
  const signed = Boolean(lab.accounts || lab.apple)
  const binary = macBinary(app)
  return async (
    database,
    label,
    presses,
    texts,
    hidden = [],
    end = 'ready'
  ) => {
    const dir = mkdtempSync(join(folder, label + '-'))
    const path = join(dir, 'probe.json')
    const ready =
      end === 'error' ? 'wait-for:error:15000' : 'wait-for:ready:15000'
    const steps = [
      signed ? 'wait-for:signed-out:15000' : ready,
      ...presses,
      'wait:250',
      'wait-for:' + end + ':15000'
    ]
    await run(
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
          HOME: folder,
          TMPDIR: folder,
          ...(signed ? {} : { VX_TODO_REFERENCE: '1' }),
          ...(lab.apple
            ? {
                TEST_ISSUER: lab.apple.issuer,
                TEST_ORIGIN: lab.apple.origin,
                TEST_SUPPORT: folder
              }
            : { VX_TODO_PORT: lab.port, VX_TODO_DATABASE: database }),
          EXACT_FEEDBACK: '0'
        }
      }
    )
    const report = JSON.parse(readFileSync(path, 'utf8'))
    lab.apple?.checkPublic(JSON.stringify(report))
    assert.deepEqual(report.script.missed, [])
    assert.equal(report.script.steps, steps.length)
    // vx-bot/NOTE: This release uses URLSession through the Swift module. Exact omits its fetch carrier and emits no transport probe for this plan.
    if (releaseLog) assert(!Object.hasOwn(report, 'transport'))
    else assert.deepEqual(report.transport.violations, [])
    const displayed = new Set(report.texts)
    for (const text of texts)
      assert(displayed.has(text), label + ': ' + JSON.stringify(report.texts))
    for (const text of hidden)
      assert(!displayed.has(text), label + ': exposed a different workspace')
    if (signed)
      assert.doesNotMatch(JSON.stringify(report.texts), /Bearer |[a-f0-9]{64}/i)
    releaseLog?.push({ signed, label, steps: report.script.steps })
    console.log('PASS AppKit', label, report.script.steps, 'steps')
    if (end === 'error' || lab.apple) return
    return signed ? readDatabase(database).entries : read(database)
  }
}

// vx-bot/NOTE: A file can change after migration. Exercise the native provider directly, without passing these copies back through the converter first.
const damagedStore = async (start, folder, source, label, corrupt) => {
  const file = join(folder, label + '.sqlite')
  copyFileSync(source, file)
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA ignore_check_constraints=ON')
    corrupt(db)
  } finally {
    db.close()
  }
  const before = readFileSync(file)
  await start(
    file,
    label,
    [],
    ['Local storage unavailable. Check the database and reopen.', 'Reload'],
    ['Native draft', 'Shared tasks', 'Sync'],
    'error'
  )
  assert.deepEqual(readFileSync(file), before)
}

const checkStorage = async (start, folder, source) => {
  const check = (label, corrupt) =>
    damagedStore(start, folder, source, label, corrupt)
  await check('foreign-table', db =>
    db.exec('CREATE TABLE sqliteDrafts(id TEXT)')
  )
  await check('ordinary-scope', db => {
    db.exec(
      'ALTER TABLE snapshots RENAME TO old; CREATE TABLE snapshots(id TEXT PRIMARY KEY, body TEXT NOT NULL, scope_key TEXT) STRICT; INSERT INTO snapshots SELECT * FROM old; DROP TABLE old'
    )
  })
  await check('trailing-data', db =>
    db.exec("UPDATE snapshots SET body=CAST(body || x'00616263' AS TEXT)")
  )
  await check('invalid-utf8', db => {
    const bytes = Buffer.from(
      db.prepare('SELECT body FROM snapshots').get().body
    )
    const offset = bytes.indexOf('Native draft')
    assert(offset > 0)
    bytes[offset] = 255
    db.prepare('UPDATE snapshots SET body=CAST(? AS TEXT)').run(bytes)
  })
  await check('duplicate-operation', db => {
    const entry = db.prepare('SELECT id,body FROM snapshots').get()
    db.prepare('UPDATE snapshots SET body=? WHERE id=?').run(
      duplicateOperation(entry),
      entry.id
    )
  })
}

export const macTest = async (folder, lab, app, releaseLog) => {
  const start = driver(app, folder, lab, releaseLog)
  const legacy = await legacyMac(folder)
  const original = readFileSync(legacy)
  const current = join(folder, 'candidate.sqlite')
  const state = validate(migrate(legacy, current, 'upgrade').entries[0])
  await checkStorage(start, folder, current)
  const draft = state.queue[0]
  const id = draft.resource_id
  const act = (label, steps, texts) => start(current, label, steps, texts)
  const sync = ['press:sync', 'wait:500']
  const { network, feed } = lab
  assert.deepEqual(
    await act(
      'upgraded',
      [],
      ['Native draft', '1 left · 1 queued · revision 0']
    ),
    state
  )
  network.drop = true
  const lost = await act('lost', sync, [
    'Sync unavailable. Changes remain on this device.'
  ])
  assert.equal(network.lost, 1)
  assert.deepEqual(lost, state)
  assert.equal((await feed()).cursor, 1)
  const synced = await act('retry', sync, ['1 left · 0 queued · revision 1'])
  assert.equal(synced.rows[id].operationId, draft.operation_id)
  assert.deepEqual(network.operations, [draft, draft])
  assert.equal((await feed()).cursor, 1)
  const done = await act(
    'complete',
    ['toggle:toggle-' + id],
    ['0 left · 1 queued · revision 1']
  )
  assert.equal(done.queue[0].done, true)
  await act('upload', sync, ['0 left · 0 queued · revision 2'])

  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(20000)
    await page.goto(lab.origin + '/reference')
    const pull = async counter => {
      await page.getByTestId('sync').click()
      await expect(page.getByTestId('count')).toHaveText(counter, {
        timeout: 20000
      })
    }
    await pull('0 left · 0 queued · revision 2')
    await expect(page.getByTestId('toggle-' + id)).toBeChecked()
    await page.getByTestId('toggle-' + id).click()
    await expect(page.getByTestId('count')).toHaveText(
      '1 left · 1 queued · revision 2'
    )
    await pull('1 left · 0 queued · revision 3')
    console.log('PASS web received the Mac completion and reopened the task')
  } finally {
    await browser.close()
  }

  await act(
    'delete-stale',
    ['press:remove-' + id],
    ['0 left · 1 queued · revision 2']
  )
  const conflict = await act('conflict', sync, [
    'Discard local changes',
    '0 left · 1 queued · revision 3'
  ])
  assert.equal(conflict.blocked[id], 409)
  const cleared = await act(
    'keep-shared',
    ['press:discard-' + id],
    ['Native draft', '1 left · 0 queued · revision 3']
  )
  assert.equal(cleared.rows[id].row.done, false)
  assert.deepEqual(cleared.blocked, {})
  network.offline = true
  const edit = await act(
    'save-offline',
    ['type:new-todo:Offline edit', 'press:add'],
    ['2 left · 1 queued · revision 3']
  )
  assert.deepEqual(
    await act('offline-restart', sync, [
      'Offline edit',
      'Sync unavailable. Changes remain on this device.'
    ]),
    edit
  )
  const restored = await legacyMac(folder, current)
  const after = join(folder, 'forward.sqlite')
  const again = validate(migrate(restored, after, 'upgrade').entries[0])
  assert.deepEqual(again.queue[0], edit.queue[0])
  assert.equal(again.queue.length, 2)
  assert.deepEqual(again.rows, edit.rows)
  assert.equal(again.cursor, edit.cursor)
  assert.deepEqual(read(current), edit)
  assert.deepEqual(readFileSync(legacy), original)
  network.offline = false
  const final = await start(after, 'resume', sync, [
    'Native draft',
    'Offline edit',
    'After rollback',
    '3 left · 0 queued · revision 5'
  ])
  assert.deepEqual(network.operations.slice(-2), again.queue)
  assert.equal((await feed()).cursor, 5)
  assert.equal(final.queue.length, 0)
  assert.deepEqual(
    await start(after, 'restart', sync, ['3 left · 0 queued · revision 5']),
    final
  )
  assert.equal((await feed()).cursor, 5)
  console.log(
    'PASS Mac rollback and second upgrade, pending edits replayed once'
  )
}
