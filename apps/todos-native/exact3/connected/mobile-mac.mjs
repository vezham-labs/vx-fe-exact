import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants, copyFileSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'

import { digest } from '../../../../vx/tools/native-kit/exact3-payload.mjs'
import { withRecoveryCopy } from '../../../../vx/tools/native-kit/exact3-recovery.mjs'
import { driver } from './mac-test.mjs'
import { packLab } from './package-lab.mjs'

const copy = (src, dest) => copyFileSync(src, dest, constants.COPYFILE_EXCL)
const open = name => ['press:' + name, 'wait-for:ready:15000']
const north = open('alice-north')
const sync = ['press:sync', 'wait:550']
const save = text => [
  'type:new-todo:' + text,
  'press:add',
  'wait:350',
  'wait-for:ready:15000'
]
const queued = '1 left · 1 queued · revision 0'
const unavailable = 'Sync unavailable. Changes remain on this device.'
const saved = '1 left · 0 queued · revision 1'

const exercise = async (app, folder, kit) => {
  const dir = join(folder, 'private')
  mkdirSync(dir, { mode: 0o700 })
  assert.equal(digest(kit.file), kit.sha256)
  execFileSync('/usr/bin/ditto', ['-x', '-k', kit.file, dir])
  const scripts = 'todos-lab/apps/todos-native/exact3/connected'
  const service = join(dir, scripts, 'todo-api')
  assert.equal(digest(service), kit.api)
  const child = spawn(process.execPath, [join(scripts, 'mobile-session.mjs')], {
    cwd: dir,
    env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir },
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 120000
  })
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const read = async () => {
    const row = await lines.next()
    assert(!row.done, 'The private service stopped before its next checkpoint')
    return JSON.parse(row.value)
  }
  try {
    const { next, port, exchange, title, other } = await read()
    assert.equal(next, 'queued')
    assert.equal(dirname(exchange), realpathSync(dir))
    const file = name => join(exchange, name + '.sqlite')
    const checkpoint = async (db, label) => {
      copy(db, file(label))
      child.stdin.write(label + '\n')
      return read()
    }
    const db = join(folder, 'client.sqlite')
    const original = digest(file('seed'))
    copy(file('seed'), db)
    const launches = []
    const act = driver(app, folder, { accounts: true, port }, launches)
    await act(
      db,
      'offline',
      [...north, ...save(title), ...sync],
      [title, queued, unavailable],
      [other]
    )
    assert.equal((await checkpoint(db, 'queued')).next, 'lost')
    await act(
      db,
      'unconfirmed',
      [...north, ...sync],
      [title, queued, unavailable],
      [other]
    )
    assert.equal((await checkpoint(db, 'lost')).next, 'peers')
    const restored = join(folder, 'recovered.sqlite')
    const upgraded = digest(file('restored'))
    copy(file('restored'), restored)
    await act(
      restored,
      'member',
      [...open('bob-north'), ...sync],
      ['Bob · North', title, saved],
      [other]
    )
    await act(
      restored,
      'other',
      [...open('alice-south'), ...save(other)],
      ['Alice · South', other, queued],
      [title]
    )
    assert.equal((await checkpoint(restored, 'peers')).next, 'synced')
    await act(restored, 'replay', [...north, ...sync], [title, saved], [other])
    await act(restored, 'reopen', north, [title, saved], [other])
    const result = await checkpoint(restored, 'synced')
    assert.deepEqual(result, {
      verified: 'closed-copies-and-go',
      attempts: 2,
      receipts: 1,
      cursor: 1
    })
    assert.deepEqual(await closed, [0, null])
    assert.equal(digest(db), digest(file('lost')))
    assert.equal(digest(file('seed')), original)
    assert.equal(digest(file('restored')), upgraded)
    assert.equal(digest(service), kit.api)
    return {
      ...result,
      launches: launches.length,
      steps: launches.reduce((n, run) => n + run.steps, 0)
    }
  } finally {
    child.stdin.end()
    await closed
  }
}

export const verifyLab = (folder, proof) =>
  withRecoveryCopy(folder, proof, 'todos', async app => {
    const kit = packLab(folder, process.env.TODO_API_BIN)
    assert.equal(kit.api, proof.rollback.api)
    return exercise(app, folder, kit)
  })
