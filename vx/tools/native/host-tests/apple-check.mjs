import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { readDatabase } from '../../../../apps/todos-native/exact3/connected/migrate.mjs'
import { stageAppleAccount } from '../../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { buildAccount } from './apple-account.mjs'
import { exerciseCredentials, waitForItems } from './apple-credentials.mjs'
import { withIssuer } from './apple-issuer.mjs'
import { exerciseRecovery } from './apple-recovery.mjs'
import { storeFile, verifyStores } from './apple-stores.mjs'
import { connect, stage } from './session.mjs'

const north = { workspace: 'north' }
const first = { path: '/api/v1/workspaces/north/changes?after=0', body: '' }
const key = JSON.stringify(['alice', 'north'])
const saved = result => assert.equal(result.saved, true, result.message)

const boundaries = async (call, fixture) => {
  const { next, checks } = fixture
  await assert.rejects(call('background', north), /Provider background/)
  await assert.rejects(
    call('enter', { ...north, workspace: '../north' }),
    /Provider enter/
  )
  assert.equal(checks.authorized, 0)
  const denied = async (workspace = 'north') => {
    await assert.rejects(call('enter', { workspace }), /Provider enter/)
    assert.equal(await call('profile'), 'null')
  }
  for (const mode of [
    'cancel',
    'path',
    'state',
    'issuer',
    'duplicate',
    'fragment'
  ]) {
    next.mode = mode
    await denied()
  }
  assert.equal(checks.authorized, 6)
  assert.equal(checks.exchanged, 0)
  next.mode = 'redirect'
  await denied()
  assert.equal(checks.exchanged, 1)
  assert.equal(checks.inspected, 0)
  fixture.verify()
  console.log(
    'PASS user activation, canceled login, wrong path, state, issuer, duplicate code, fragments and token redirects'
  )
  next.mode = 'ok'
  next.subject = 'unassigned'
  await denied()
  next.subject = 'subject-01'
  await denied('south')
  await denied('unknown')
  next.readOnly = true
  await denied()
  next.readOnly = false
  assert.equal(checks.revoked, 4)
  console.log(
    'PASS unassigned subject, reader membership, missing workspace and read-only scope refused before local access'
  )

  const epoch = await call('enter', north)
  const profile = JSON.parse(await call('profile'))
  assert.deepEqual(Object.keys(profile).sort(), [
    'accountId',
    'epoch',
    'lifetime',
    'workspaceId'
  ])
  assert(profile.lifetime > 0 && profile.lifetime <= 300000)
  assert.equal(profile.epoch, epoch)
  await assert.rejects(call('lookup', { epoch, key }), /Provider lookup/)
  const count = checks.inspected
  for (const path of [
    '/api/v1/workspaces/south/changes?after=0',
    first.path + '&extra=1',
    first.path.replace('=0', '=2'),
    'https://elsewhere.invalid/',
    '/auth/native/north'
  ])
    await assert.rejects(
      call('exchange', { epoch, path, body: '' }),
      /Provider exchange/
    )
  await assert.rejects(
    call('exchange', {
      epoch,
      path: '/api/v1/workspaces/north/mutations',
      body: '{}'
    }),
    /Provider exchange/
  )
  assert.equal(checks.inspected, count)
  assert.equal(
    JSON.parse(await call('exchange', { epoch, ...first })).status,
    200
  )
  assert.equal(await call('lookup', { epoch, key }), '')
  next.mode = 'pause'
  assert.equal(await call('interrupt', { epoch, ...first }), true)
  next.mode = 'ok'
  assert.equal(fixture.latest().active, false)
  assert.equal(await call('profile'), 'null')
  console.log(
    'PASS feed required before SQLite access, scoped routes, pending read canceled before revocation and credential-free profile'
  )
}

const exercise = async (dir, start, todos, fixture) => {
  const { next, checks } = fixture
  const run = async action => {
    const probe = connect(start(fixture))
    const call = async (op, args) => {
      const result = await probe.call(op, args)
      fixture.checkPublic(JSON.stringify(result))
      return result
    }
    todos.bind(call)
    try {
      assert((await todos.localTasks()).choose)
      await action(call)
    } finally {
      await probe.stop()
    }
  }
  const file = storeFile(dir, fixture, 'alice')
  const snapshot = () =>
    JSON.parse(readDatabase(file).entries.find(entry => entry.id === key).body)
  const login = async (call, account = 'alice') => {
    next.subject = account === 'alice' ? 'subject-01' : 'subject-02'
    const epoch = await call('enter', north)
    saved(await todos.confirmProfile(epoch))
    const result = await todos.localTasks()
    assert.equal(result.epoch, epoch)
    assert.equal(result.account, account + ' · north')
    assert.match(result.epoch, /^[0-9a-f-]{36}$/)
    return result
  }
  const title = 'Queued on a Mac 🐘'
  let previous, operation
  await run(async call => {
    await boundaries(call, fixture)
    const alice = await login(call)
    previous = alice.epoch
    saved(await todos.addTask(previous, title))
    operation = snapshot().queue[0].operation_id
    next.mode = 'unavailable'
    assert.equal((await todos.syncTasks(previous)).saved, false)
    assert.equal((await todos.localTasks()).queued, 1)
    assert.equal(snapshot().queue[0].operation_id, operation)
    next.mode = 'ok'
    fixture.latest().active = false
    const denied = await todos.syncTasks(previous)
    assert.equal(denied.saved, false)
    assert.equal(denied.message, 'Session ended. Sign in again.')
    await waitForItems(call, 0)
    assert((await todos.localTasks()).choose)
    await assert.rejects(
      call('lookup', { epoch: previous, key }),
      /Provider lookup/
    )
    assert.equal(snapshot().queue[0].operation_id, operation)
    const bob = await login(call, 'bob')
    assert.equal(bob.queued, 0)
    await assert.rejects(
      call('lookup', { epoch: bob.epoch, key }),
      /Provider lookup/
    )
    assert.equal(await call('leave', { epoch: previous }), false)
    saved(await todos.syncTasks(bob.epoch))
    assert.equal((await todos.localTasks()).items.length, 0)
    fixture.latest().scope = 'todos.read'
    assert.equal(
      (await todos.syncTasks(bob.epoch)).message,
      'Workspace access removed.'
    )
    await waitForItems(call, 0)
    assert((await todos.localTasks()).choose)
    console.log(
      'PASS issuer outage, live revocation and scope downgrade, old epoch rejection, personal queue hidden from a teammate'
    )
    const fresh = await login(call)
    assert.notEqual(fresh.epoch, previous)
    previous = fresh.epoch
    assert.equal(fresh.queued, 1)
    assert.equal(snapshot().queue[0].operation_id, operation)
  })
  await run(async call => {
    await assert.rejects(call('stamp', { epoch: previous }), /Provider stamp/)
    const alice = await login(call)
    assert.notEqual(alice.epoch, previous)
    assert.equal(alice.queued, 1)
    saved(await todos.syncTasks(alice.epoch))
    saved(await todos.syncTasks(alice.epoch))
    const data = await todos.localTasks()
    assert.equal(data.queued, 0)
    assert.equal(data.cursor, 1)
    assert.equal(data.items.length, 1)
    assert.equal(data.items[0].title, title)
    next.mode = 'offline'
    assert.equal(await call('leave', { epoch: alice.epoch }), false)
    await waitForItems(call, 0)
    assert((await todos.localTasks()).choose)
    next.mode = 'ok'
    const bob = await login(call, 'bob')
    saved(await todos.syncTasks(bob.epoch))
    assert.equal((await todos.localTasks()).items[0].title, title)
    assert.equal(await call('leave', { epoch: bob.epoch }), true)
    console.log(
      'PASS clean restart, owner-only queued replay, one server cursor, shared readback and local sign-out during revocation outage'
    )
    next.mode = 'short'
    const short = await login(call)
    assert.equal((await call('storage')).items, 1)
    await delay(2150)
    await waitForItems(call, 0)
    assert((await todos.localTasks()).choose)
    await assert.rejects(
      call('lookup', { epoch: short.epoch, key }),
      /Provider lookup/
    )
    fixture.checkPublic(readFileSync(file))
    console.log(
      'PASS credential cleanup on revocation, role loss, offline sign-out and unattended expiry'
    )
    console.log(
      'PASS short lease expiry and credential scan of bridge replies and local SQLite'
    )
  })
  await run(call => exerciseCredentials(call, fixture, todos))
  verifyStores(dir, fixture, [
    ['alice', 'north'],
    ['bob', 'north']
  ])
  fixture.checkPublic(readFileSync(file))
  fixture.verify()
  console.log(
    'PASS fresh S256 challenges and token checks',
    JSON.stringify(checks)
  )
}

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the Go API with native OAuth support'
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-apple-account-')))
try {
  const todos = await stage(dir, 'todos', 'ios', stageAppleAccount)
  const start = buildAccount(dir)
  await withIssuer(dir, async fixture => {
    await exercise(dir, start, todos, fixture)
    await exerciseRecovery(dir, start, todos, fixture)
    console.log(
      'PASS Apple recovery issuer checks',
      JSON.stringify(fixture.checks)
    )
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
