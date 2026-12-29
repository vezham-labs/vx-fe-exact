import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { nativeIssuer } from '../../../vx/tools/native/host-tests/account-issuer.mjs'
import { verifyStores } from '../../../vx/tools/native/host-tests/account-stores.mjs'
import {
  client as androidClient,
  buildAndroidAccount
} from '../../../vx/tools/native/host-tests/android-account.mjs'
import { buildAccount } from '../../../vx/tools/native/host-tests/apple-account.mjs'
import { connect, stage } from '../../../vx/tools/native/host-tests/session.mjs'
import { stageAppleAccount } from '../../todos-native/exact3/connected/native-account/stage.mjs'
import { button, field, open, rows, verifyStorage } from './account-check.mjs'

const appleClient = 'todos-apple'
const clients = [appleClient, androidClient]
const user = { alice: 'subject-01', bob: 'subject-02' }
const initial = 'Created in Chromium'
const pending = 'Pending on the Mac'
const saved = result => assert.equal(result.saved, true, result.message)
const title = (page, value) =>
  page.getByRole('checkbox', { name: value, exact: true })

const ledger = (folder, expected) => {
  const db = new DatabaseSync(join(folder, 'test.db.workspaces/north.sqlite'), {
    readOnly: true
  })
  try {
    const ids = db
      .prepare('SELECT id FROM operations ORDER BY rowid')
      .all()
      .map(row => row.id)
    assert.deepEqual(ids, expected)
    assert.deepEqual(
      db
        .prepare('SELECT cursor FROM changes ORDER BY cursor')
        .all()
        .map(row => row.cursor),
      expected.map((_, i) => i + 1)
    )
  } finally {
    db.close()
  }
}

const session = (kit, issuer, provider, origin) => {
  const fixture = {
    ...issuer,
    issuer: provider.issuer,
    origin,
    client: kit.client
  }
  const { todos } = kit
  let probe, epoch
  const call = async (op, args) => {
    const value = await probe.call(op, args)
    assert(!provider.hasSecret(JSON.stringify(value)))
    return value
  }
  const stop = async () => {
    const old = probe
    probe = undefined
    if (old) await old.stop()
  }
  const enter = async who => {
    if (!probe) {
      probe = connect(kit.start(fixture))
      todos.bind(call)
    }
    assert((await todos.localTasks()).choose)
    issuer.next.subject = user[who]
    const before = issuer.latest(kit.client)
    epoch = await call('enter', { workspace: 'north' })
    const grant = issuer.latest(kit.client)
    assert(grant && grant !== before && grant.active && grant.sub === user[who])
    saved(await todos.confirmProfile(epoch))
    const data = await todos.localTasks()
    assert.equal(data.account, who + ' · north')
    return data
  }
  const sync = async () => {
    saved(await todos.syncTasks(epoch))
    const data = await todos.localTasks()
    assert.equal(data.queued, 0)
    assert.equal(data.reviews.length, 0)
    return data
  }
  return {
    stop,
    enter,
    sync,
    async queue(value) {
      saved(await todos.addTask(epoch, value))
      const data = await todos.localTasks()
      assert.equal(data.queued, 1)
      const op = data.items.find(row => row.title === value)?.operation
      assert(op, 'Missing operation for the queued task')
      return op
    },
    async complete(row) {
      saved(
        await todos.changeTask(
          epoch,
          row.id,
          row.version,
          row.operation,
          true,
          false
        )
      )
      const local = await todos.localTasks()
      assert.equal(local.queued, 1)
      const op = local.items.find(item => item.id === row.id)?.operation
      assert(op, 'Missing operation for the completed task')
      return op
    },
    async signOut() {
      assert.equal(await call('leave', { epoch }), true)
      assert((await todos.localTasks()).choose)
      assert.equal(issuer.latest(kit.client).active, false)
    },
    async rejected(expected) {
      const result = await todos.syncTasks(epoch)
      assert.equal(result.saved, false)
      assert.equal(result.message, expected)
      const local = await todos.localTasks()
      if (expected.startsWith('Sync unavailable')) {
        assert.equal(local.queued, 1)
        return
      }
      assert(local.choose)
      await assert.rejects(call('stamp', { epoch }), /Provider stamp/)
    },
    verify: scopes =>
      verifyStores(
        kit.root,
        fixture,
        scopes.map(who => [who, 'north'])
      )
  }
}

const signIn = async (page, provider) => {
  await expect(button(page, 'Sign in')).toBeVisible()
  await expect(field(page)).toHaveCount(0)
  provider.next(user.bob)
  await button(page, 'Sign in').click()
  await open(page, 'bob')
  await verifyStorage(page, provider)
}

const exercise = async ({
  page,
  origin,
  provider,
  folder,
  restart,
  issuer,
  apple,
  android
}) => {
  const receipts = []
  await page.goto(origin + '/connected#account/north')
  await signIn(page, provider)
  await field(page).fill(initial)
  await button(page, 'Add').click()
  await expect(title(page, initial)).toBeVisible()
  await open(page, 'bob')
  assert.equal(provider.writes.length, 1)
  receipts.push('bob:' + JSON.parse(provider.writes[0]).operation_id)
  ledger(folder, receipts)
  for (const host of [apple, android]) {
    await host.enter('alice')
    const local = await host.sync()
    assert.equal(local.cursor, 1)
    assert.deepEqual(
      local.items.map(r => r.title),
      [initial]
    )
  }
  console.log(
    'PASS Chromium wrote as Bob and the Swift and Kotlin clients independently opened Alice’s workspace at revision 1'
  )
  const op = await apple.queue(pending)
  provider.policy('reader')
  for (const host of [apple, android])
    await host.rejected('Workspace access removed.')
  ledger(folder, receipts)
  await apple.enter('bob')
  const other = await apple.sync()
  assert.equal(other.queued, 0)
  assert.deepEqual(
    other.items.map(row => row.title),
    [initial]
  )
  await apple.signOut()
  console.log(
    'PASS live role downgrade closed both native editors, prevented the queued commit and kept Alice’s draft hidden from Bob'
  )

  provider.policy()
  const owner = await apple.enter('alice')
  assert.equal(owner.queued, 1)
  assert.equal(owner.items.find(row => row.title === pending)?.operation, op)
  await android.enter('alice')
  const before = provider.writes.length
  provider.drop()
  await apple.rejected('Sync unavailable. Changes remain on this device.')
  assert(provider.lost)
  receipts.push('alice:' + op)
  ledger(folder, receipts)
  const shared = await android.sync()
  assert.equal(shared.cursor, 2)
  const item = shared.items.find(row => row.title === pending)
  assert(item && !item.done)
  await apple.stop()
  await restart()
  const replay = await apple.enter('alice')
  assert.equal(replay.queued, 1)
  assert.equal(replay.items.find(row => row.title === pending)?.operation, op)
  assert.equal((await apple.sync()).cursor, 2)
  const submissions = provider.writes.slice(before)
  assert.equal(submissions.length, 2)
  assert.equal(submissions[0], submissions[1])
  assert.equal(JSON.parse(submissions[0]).operation_id, op)
  ledger(folder, receipts)
  console.log(
    'PASS Go and Swift restarted after a lost acknowledgement and replayed identical bytes with one owner receipt and one change'
  )
  const update = await android.complete(item)
  assert.equal((await android.sync()).cursor, 3)
  receipts.push('alice:' + update)
  ledger(folder, receipts)
  const current = await apple.sync()
  assert.equal(current.cursor, 3)
  assert.equal(current.items.find(row => row.id === item.id)?.done, true)
  // vx-bot/NOTE: Reload the document with the pre-restart cookie intact.
  // Navigating to the same fragment can leave the old editor mounted.
  await page.reload()
  await signIn(page, provider)
  await expect(title(page, pending)).toBeChecked()
  await expect(title(page, initial)).not.toBeChecked()
  const browserRows = await rows(page)
  assert.equal(browserRows.length, 1)
  assert.equal(browserRows[0].cursor, 3)
  assert.equal(browserRows[0].queue.length, 0)
  assert.equal(browserRows[0].scope.accountId, 'bob')
  console.log(
    'PASS Android completion reached Swift and React at revision 3 after fresh browser authentication'
  )
  issuer.latest(androidClient).active = false
  await android.rejected('Session ended. Sign in again.')
  assert.equal((await apple.sync()).cursor, 3)
  await apple.signOut()
  await button(page, 'Sync now').click()
  await open(page, 'bob')
  await expect(title(page, pending)).toBeChecked()
  await verifyStorage(page, provider)
  ledger(folder, receipts)
  apple.verify(['alice', 'bob'])
  android.verify(['alice'])
  issuer.verify()
  assert.equal(provider.check(), 2)
  console.log(
    'PASS per-client revocation, isolated SQLite partitions, clean browser storage and three actor-bound receipts'
  )
  console.log('PASS shared issuer checks', JSON.stringify(issuer.checks))
}

export const prepareNativeAccounts = async (folder, origin) => {
  const root = name => {
    const path = join(realpathSync(folder), name)
    mkdirSync(path, { mode: 0o700 })
    return path
  }
  const mac = root('apple')
  const mobile = root('android')
  const appleKit = {
    root: mac,
    client: appleClient,
    todos: await stage(mac, 'todos', 'ios', stageAppleAccount),
    start: buildAccount(mac)
  }
  const androidKit = {
    root: mobile,
    client: androidClient,
    ...(await buildAndroidAccount(mobile))
  }
  const secret = randomBytes(32).toString('base64url')
  const issuer = nativeIssuer(origin, secret, clients)
  return {
    issuer: {
      ...issuer,
      policy: address => ({
        client_ids: clients,
        resource: origin + '/api/v1',
        introspection_endpoint: address + '/introspect',
        introspection_client_id: 'todos-api',
        introspection_secret: secret
      })
    },
    async run(test) {
      const { browser, provider } = test
      const apple = session(appleKit, issuer, provider, origin)
      const android = session(androidKit, issuer, provider, origin)
      const context = await browser.newContext()
      try {
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', e => errors.push(e.name))
        page.setDefaultTimeout(15000)
        await exercise({ ...test, issuer, page, apple, android })
        assert.deepEqual(errors, [])
      } finally {
        await Promise.all([apple.stop(), android.stop(), context.close()])
      }
    }
  }
}
