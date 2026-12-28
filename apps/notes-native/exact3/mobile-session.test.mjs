import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  constants,
  copyFileSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

import {
  frameEvidence,
  selectSimulator,
  simulatorKit
} from '../../../vx/tools/native/exact3-simulator.mjs'
import { stageNotes } from '../../../vx/tools/native/exact3-stage.mjs'
import { kitName, kitRevision } from '../../../vx/tools/release/exact3-kit.mjs'
import { digest, manifest } from '../../../vx/tools/release/exact3-payload.mjs'
import { simulatorNotes } from './mobile-session-ios.mjs'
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
  change(request)
}
const change = request => {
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

const pin = '117111F7-1111-4444-BAEE-123456789ABC'
const devices = (
  name = 'iPhone 17 Pro',
  model = 'iPhone-17-Pro',
  runtime = '26-3'
) => ({
  ['com.apple.CoreSimulator.SimRuntime.iOS-' + runtime]: [
    {
      isAvailable: true,
      udid: pin,
      name,
      state: 'Booted',
      deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.' + model
    }
  ]
})
test('choose only the pinned and booted iPhone, iPad or dedicated Duo', () => {
  const phone = devices()
  const tablet = devices('iPad Pro 11-inch (M5)', 'iPad-Pro-11-inch-M5')
  const duo = devices('Vezham Native Go Duo', 'iPhone-Duo', '27-3')
  for (const [family, list] of [
    ['iphone', phone],
    ['ipad', tablet],
    ['duo', duo]
  ])
    assert.equal(selectSimulator(list, family, pin).family, family)
  assert.throws(() => selectSimulator(phone, 'iphone', 'booted'))
  assert.throws(() =>
    selectSimulator(phone, 'iphone', pin.replace('117', '881'))
  )
  assert.throws(() => selectSimulator(tablet, 'iphone', pin))
  assert.throws(() =>
    selectSimulator(devices('iPhone Duo', 'iPhone-Duo', '27-3'), 'duo', pin)
  )
  Object.values(phone)[0][0].state = 'Shutdown'
  assert.throws(
    () => selectSimulator(phone, 'iphone', pin),
    /Boot the dedicated/
  )
})
const tree = (label, now = Date.now()) => {
  const labels = [label, 'Vezham Notes']
  if (!label.startsWith('Cannot')) labels.push('On this device')
  const viewport = [0, 12, 375, 628]
  return {
    sessions: [
      {
        refusal: '',
        revision: 2,
        viewport,
        nodes: labels.map(text => ({ text, frame: [0, 0, 80, 25] }))
      }
    ],
    contentArea: viewport,
    processStartUnix: now / 1000,
    presentTargetUnix: now / 1000 + 0.02,
    launchProxyMs: 20,
    mainStallMs: 5,
    pendingFrames: 1
  }
}
test('require the current UIKit frame, valid timings and no private label after refusal', () => {
  const check = sample =>
    frameEvidence(sample, ['1 note'], ['hidden'], 2000, 2500)
  assert.equal(check(tree('1 note', 2000)).revision, 2)
  for (const patch of [
    { pendingFrames: -1 },
    { processStartUnix: 1 },
    { launchProxyMs: 10 },
    { mainStallMs: null },
    { contentArea: [0, 0, 0, 95] },
    { sessions: [] }
  ])
    assert.throws(() => check({ ...tree('1 note', 2000), ...patch }))
  const sample = tree('1 note', 2000)
  sample.sessions[0].nodes.push({ text: 'hidden' })
  assert.throws(() => check(sample), /Unexpected notebook/)
  sample.sessions[0].nodes.pop()
  sample.sessions[0].nodes[0].frame[2] = 0
  assert.throws(() => check(sample), /Missing expected/)
})

// vx-bot/NOTE: Substitute only the platform commands. Keep artifact, app, database and report checks live.
const simulatorFixture = (t, mode = '') => {
  const root = realpathSync(dir(t))
  const kit = join(root, 'artifact')
  const source = join(root, 'inputs')
  const installed = join(root, 'installed.app')
  const home = join(root, 'data')
  const docs = join(home, 'Documents')
  for (const path of [kit, installed, docs])
    mkdirSync(path, { recursive: true })
  const binary = join(installed, 'Notes')
  writeFileSync(binary, mode === 'stale' ? 'wrong' : 'current')
  stageNotes(source, 'ios')
  const file = 'simulator.zip'
  writeFileSync(join(kit, file), 'test archive')
  const bundle = 'app.vezham.notes.exact3'
  const proof = {
    id: '342',
    attempt: '1',
    commit: 'b'.repeat(40),
    product: 'notes',
    target: 'ios',
    bundle,
    exact: kitRevision,
    purpose: 'lab-only',
    inputs: manifest(source),
    file,
    sha256: digest(join(kit, file))
  }
  if (mode === 'old-input') proof.inputs[0].sha256 = '1'.repeat(64)
  const receipt = join(kit, 'build.json')
  writeFileSync(receipt, JSON.stringify(proof))
  const options = {
    EXACT_SIM: pin,
    VX_LAB_FAMILY: 'iphone',
    VX_KIT_DIR: kit,
    VX_KIT_NAME: kitName(proof),
    VX_KIT_RECEIPT_SHA256: digest(receipt)
  }
  const events = []
  let command
  let pid = mode === 'busy' ? 500 : undefined
  const run = (program, args, child) => {
    if (program === '/usr/bin/ditto') {
      const extracted = join(args[3], 'Notes.app')
      mkdirSync(extracted)
      writeFileSync(join(extracted, 'Notes'), 'current')
      return ''
    }
    if (program === '/usr/bin/codesign') return ''
    if (program === '/usr/bin/plutil')
      return args[1] === 'CFBundleIdentifier' ? bundle : 'Notes'
    if (program === '/bin/ps' && args[0] === '-ww') {
      assert.deepEqual(args, ['-ww', '-p', String(pid), '-o', 'command='])
      return command
    }
    if (program === '/bin/ps') return pid ? String(pid) + ' ' + binary : ''
    if (program === '/bin/kill') {
      assert.deepEqual(args, ['-TERM', String(pid)])
      events.push('stop')
      pid = undefined
      return ''
    }
    assert.equal(program, 'xcrun')
    if (args[0] === 'lipo') return 'arm64'
    if (args[0] === 'vtool') return 'platform IOSSIMULATOR'
    assert.equal(args[0], 'simctl')
    if (args[1] === 'list') return JSON.stringify({ devices: devices() })
    assert.equal(args[2], pin)
    assert.equal(args[3], bundle)
    if (args[1] === 'get_app_container')
      return args[4] === 'app' ? installed : home
    assert.equal(args[1], 'launch')
    assert.equal(args[4], '--tree')
    assert.equal(args[6], '--main-stall-probe')
    assert.deepEqual(Object.keys(child), ['SIMCTL_CHILD_VX_NOTES_DATABASE'])
    assert(child.SIMCTL_CHILD_VX_NOTES_DATABASE.startsWith(docs + '/vx-lab-'))
    events.push('start')
    command =
      binary + ' --tree ' + (mode === 'foreign' ? 'other.json' : args[5])
    const assigned = 700 + events.length
    pid = mode === 'switched' ? 801 : assigned
    const record = tree(mode === 'bad-frame' ? 'Wrong' : args[7])
    writeFileSync(join(docs, args[5]), JSON.stringify(record))
    const action = ['opened', 'edited', 'trashed', 'restored', 'refused'][
      Math.floor(events.length / 2)
    ]
    const output = child.SIMCTL_CHILD_VX_NOTES_DATABASE
    if (action !== 'opened' && action !== 'refused') {
      setTimeout(
        () => change({ name: action, body: 'Saved offline', output }),
        100
      )
    }
    return bundle + ': ' + assigned
  }
  const start = () => simulatorKit(root, 'notes', options, run)
  return { root, start, events, docs }
}
test('the simulator handoff checks five launches, three edits and eight real SQLite files', async t => {
  const { root, start, events, docs } = simulatorFixture(t)
  const result = await simulatorNotes(root, start())
  assert.deepEqual(events, Array(5).fill(['start', 'stop']).flat())
  assert.deepEqual(readdirSync(docs), [])
  assert.equal(result.storage.revision, 5)
  assert.equal(Object.keys(result.storage.sha256).length, 8)
  assert.equal(result.storage.sha256.refused, result.storage.sha256.newer)
  assert.equal(new Set(result.launches.map(row => row.pid)).size, 5)
  assert(!JSON.stringify(result).includes('Journey '))
  assert(!JSON.stringify(result).includes(pin))
})
test('a different build, changed input, busy app or replaced PID must not receive a stop', async t => {
  for (const mode of [
    'stale',
    'old-input',
    'busy',
    'foreign',
    'switched',
    'bad-frame'
  ]) {
    const { root, start, events } = simulatorFixture(t, mode)
    await assert.rejects(
      async () => simulatorNotes(root, start()),
      {
        stale: /Installed app differs/,
        'old-input': /Stale simulator sources/,
        busy: /already owns/,
        switched: /Unexpected simulator process/,
        foreign: /another session/,
        'bad-frame': /Missing expected/
      }[mode]
    )
    assert.deepEqual(
      events,
      ['switched', 'foreign'].includes(mode)
        ? ['start']
        : mode === 'bad-frame'
          ? ['start', 'stop']
          : []
    )
  }
})
