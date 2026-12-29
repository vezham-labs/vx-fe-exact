import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import {
  button,
  field,
  open,
  replaceLogin,
  rows,
  verifyReceipt,
  verifyStorage
} from './account-check.mjs'

const title = 'Offline work from the newer build'
const task = page => page.getByRole('checkbox', { name: title, exact: true })

// vx-bot/NOTE: Keep the same cookie jar and database. A new document must
// fetch the actual route bytes for each release, without an offline shell.
export const visitAccount = (context, origin, activate) => async release => {
  activate(release)
  const page = await context.newPage()
  const [reply] = await Promise.all([
    page.waitForResponse(origin + release.route, { timeout: 10000 }),
    page.goto(origin + '/connected#account/north')
  ])
  assert.equal(reply.status(), 200)
  assert.equal(reply.fromServiceWorker(), false)
  assert.equal(
    createHash('sha256')
      .update(await reply.body())
      .digest('hex'),
    release.hash
  )
  assert.equal(
    await page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    false
  )
  console.log('Loaded account web payload', release.normalized)
  return page
}

export const verifyAccountRollback = async ({
  browser,
  origin,
  lab,
  server,
  folder,
  releases: { previous, candidate },
  activate
}) => {
  const context = await browser.newContext()
  const errors = []
  const writes = []
  context.on('weberror', error => errors.push(error.error().name))
  context.on('response', response => {
    if (response.url() === origin + '/api/v1/workspaces/north/mutations')
      writes.push(response)
  })

  const visit = visitAccount(context, origin, activate)

  try {
    const initial = await visit(previous)
    await button(initial, 'Sign in').click()
    await open(initial, 'alice')
    await verifyStorage(initial, server)
    await initial.close()

    const upgraded = await visit(candidate)
    await open(upgraded, 'alice')
    await context.setOffline(true)
    await field(upgraded).fill(title)
    await button(upgraded, 'Add').click()
    await expect(task(upgraded)).toBeVisible()
    const [pending] = await rows(upgraded)
    assert.deepEqual(pending.scope, {
      accountId: 'alice',
      workspaceId: 'north'
    })
    assert.equal(pending.queue.length, 1)
    const id = pending.queue[0].operation_id
    assert(id)
    await verifyStorage(upgraded, server)
    await upgraded.close()
    await context.setOffline(false)
    console.log(
      'PASS the upgraded client kept the login and saved one offline edit'
    )

    // vx-bot/NOTE: Simulate a new login without reopening the editor or
    // giving the candidate a chance to upload its pending mutation.
    server.choose('bob')
    const callback = await context.newPage()
    await callback.goto(origin + '/connected-assets.json')
    await replaceLogin(callback)
    await callback.close()
    const restored = await visit(previous)
    await open(restored, 'bob')
    await expect(task(restored)).toHaveCount(0)
    await expect(restored.getByRole('listitem')).toHaveCount(0)
    // vx-bot/NOTE: An empty change page never materializes a new snapshot.
    assert.deepEqual(await rows(restored), [pending])
    assert.equal(writes.length, 0)
    assert.deepEqual(server.writes, [])
    assert.deepEqual(lab.operations, [])
    await verifyStorage(restored, server)
    console.log('PASS rollback kept the offline edit out of the second account')

    await button(restored, 'Sign out').click()
    await expect(button(restored, 'Sign in')).toBeVisible()
    server.choose('alice')
    lab.dropNext()
    await button(restored, 'Sign in').click()
    await open(restored, 'alice')
    await expect(task(restored)).toBeVisible()
    assert.equal(lab.lostReplies, 1)
    assert.deepEqual(
      writes.map(reply => reply.status()),
      [503, 200]
    )
    assert.equal(writes[0].request().postData(), writes[1].request().postData())
    assert.equal(writes[0].request().postDataJSON().operation_id, id)
    verifyReceipt(folder, id)
    await verifyStorage(restored, server)
    await restored.close()
    console.log(
      'PASS the previous client replayed one edit after a lost receipt'
    )

    const current = await visit(candidate)
    await open(current, 'alice')
    await expect(task(current)).toBeVisible()
    const final = await rows(current)
    assert.equal(final.length, 1)
    assert.deepEqual(final[0].scope, pending.scope)
    assert.deepEqual(final[0].queue, [])
    assert.equal(final[0].cursor, 1)
    assert.deepEqual(server.writes, ['alice', 'alice'])
    assert.deepEqual(lab.operations, [id, id])
    assert.equal(writes.length, 2)
    verifyReceipt(folder, id)
    await verifyStorage(current, server)
    assert.deepEqual(errors, [])
    console.log('PASS re-upgrade retained one Go change and no pending writes')
  } finally {
    await context.close()
  }
}
