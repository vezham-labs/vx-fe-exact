import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const north = { workspace: 'north' }
const key = JSON.stringify(['alice', 'north'])
const first = { path: '/api/v1/workspaces/north/changes?after=0', body: '' }

export const waitForItems = async (call, count) => {
  for (let i = 0; i < 100; i++) {
    if ((await call('storage')).items === count) return
    await delay(10)
  }
  assert.equal((await call('storage')).items, count)
}

export const exerciseCredentials = async (call, fixture, todos) => {
  const { next, checks } = fixture
  next.subject = 'subject-01'
  next.mode = 'ok'
  const storage = fault => call('storage', fault === undefined ? {} : { fault })
  const remaining = n => waitForItems(call, n)
  const open = async (prefix = '') => {
    const epoch = await call(prefix + 'enter', north)
    const feed = JSON.parse(
      await call(prefix + 'exchange', { epoch, ...first })
    )
    assert.equal(feed.status, 200)
    return epoch
  }
  assert.deepEqual(await storage(), { items: 0, adds: 0, deletes: 0 })
  const beforeLogin = checks.authorized
  for (const fault of ['absent', 'shared', 'prefix']) {
    await storage(fault)
    await assert.rejects(call('enter', north), /Provider enter/)
    assert.equal(checks.authorized, beforeLogin)
    assert.equal(await call('profile'), 'null')
  }
  console.log(
    'PASS missing, shared and malformed Keychain groups refused before browser activation'
  )
  for (const fault of ['entitlement', 'duplicate', 'locked', 'corrupt']) {
    const before = await storage(fault)
    const count = checks.revoked
    await assert.rejects(call('enter', north), /Provider enter/)
    assert.equal(checks.revoked, count + 1)
    assert.equal(fixture.latest().active, false)
    assert.equal(await call('profile'), 'null')
    const added = Number(fault === 'locked' || fault === 'corrupt')
    assert.deepEqual(await storage(''), {
      items: 0,
      adds: before.adds + added,
      deletes: before.deletes + added
    })
  }
  console.log(
    'PASS missing entitlement, duplicate item and failed readback refuse login and revoke the grant without deleting an unowned item'
  )
  for (const [fault, op, args] of [
    ['locked', 'lookup', { key }],
    ['missing', 'commit', { key, previous: '', next: '{}' }],
    ['corrupt', 'exchange', first],
    ['locked', 'stamp', {}]
  ]) {
    const epoch = await open()
    const inspected = checks.inspected
    await storage(fault)
    await assert.rejects(
      call(op, { ...args, epoch }),
      new RegExp('Provider ' + op)
    )
    assert.equal(checks.inspected, inspected)
    assert.equal(await call('profile'), 'null')
    await remaining(0)
    await storage('')
    await assert.rejects(call('lookup', { key, epoch }), /Provider lookup/)
  }
  console.log(
    'PASS locked, missing and corrupted items close access to SQLite, IDs and network without a cached bearer fallback'
  )
  const a = await open()
  next.subject = 'subject-02'
  const b = await open('second-')
  assert.notEqual(a, b)
  assert.equal((await storage('swap')).items, 2)
  assert.equal(await call('profile'), 'null')
  await remaining(1)
  await storage('')
  assert.equal(JSON.parse(await call('second-profile')).epoch, b)
  assert.equal(await call('second-leave', { epoch: a }), false)
  assert.equal(
    JSON.parse(await call('second-exchange', { epoch: b, ...first })).status,
    200
  )
  assert.equal(await call('second-leave', { epoch: b }), true)
  assert.equal((await storage()).items, 0)
  console.log(
    'PASS two module instances isolate swapped items and stale sign-out'
  )
  next.subject = 'subject-01'
  const epoch = await open()
  await storage('delete')
  const response = await todos.leaveProfile(epoch, false)
  assert.equal(
    response.message,
    'Signed out here. Cleanup could not be confirmed.'
  )
  assert.equal(fixture.latest().active, false)
  assert.equal((await storage('')).items, 1)
  assert.equal(await call('profile'), 'null')
  await assert.rejects(call('lookup', { key, epoch }), /Provider lookup/)
  const fresh = await open()
  assert.equal((await storage('swap')).items, 2)
  assert.equal(await call('profile'), 'null')
  await remaining(1)
  await storage('')
  assert.equal(await call('leave', { epoch: fresh }), false)
  console.log(
    'PASS failed delete reports incomplete cleanup, revokes access and prevents reuse of the orphaned ciphertext'
  )
  const final = await open()
  assert.equal((await storage()).items, 2)
  await call('destroy')
  await remaining(1)
  assert.equal(await call('profile'), 'null')
  await assert.rejects(call('enter', north), /Provider enter/)
  await assert.rejects(call('stamp', { epoch: final }), /Provider stamp/)
  console.log(
    'PASS module teardown removes only its own item and prevents further login'
  )
}
