import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

import {
  button,
  field,
  open,
  rows,
  verifyReceipt,
  verifyStorage
} from './account-check.mjs'
import { visitAccount } from './account-rollback.mjs'

const title = 'Recover after a service restart'
const task = page => page.getByRole('checkbox', { name: title, exact: true })
const loggedOut = async page => {
  await expect(button(page, 'Sign in')).toBeVisible()
  await expect(field(page)).toHaveCount(0)
  await expect(task(page)).toHaveCount(0)
}

export const verifyOidcRollback = async ({
  browser,
  origin,
  provider,
  folder,
  releases: { previous, candidate },
  activate,
  upgrade,
  rollback
}) => {
  const context = await browser.newContext()
  context.setDefaultTimeout(12000)
  const visit = visitAccount(context, origin, activate)
  const errors = [],
    writes = []
  context.on('weberror', error => errors.push(error.error().name))
  const endpoint = origin + '/api/v1/workspaces/north/mutations'
  context.on('response', response => {
    if (response.url() === endpoint) writes.push(response)
  })
  const enter = async (page, who) => {
    await loggedOut(page)
    provider.next(who === 'alice' ? 'subject-01' : 'subject-02')
    const before = provider.check()
    await button(page, 'Sign in').click()
    await open(page, who)
    assert.equal(provider.check(), before + 1)
    await verifyStorage(page, provider)
  }
  try {
    const original = await visit(previous)
    await enter(original, 'alice')
    await upgrade()
    await button(original, 'Sync now').click()
    await button(original, 'Check session').click()
    await enter(original, 'alice')
    await original.close()
    console.log(
      'PASS changing Go processes required fresh sign-in on the previous client'
    )

    const current = await visit(candidate)
    await open(current, 'alice')
    await context.setOffline(true)
    await field(current).fill(title)
    await button(current, 'Add').click()
    await expect(task(current)).toBeVisible()
    const [pending] = await rows(current)
    assert.deepEqual(pending.scope, {
      accountId: 'alice',
      workspaceId: 'north'
    })
    assert.equal(pending.queue.length, 1)
    const operation = pending.queue[0].operation_id
    assert(operation)
    await verifyStorage(current, provider)
    await current.close()
    await context.setOffline(false)
    activate(previous)
    await rollback()
    const restored = await visit(previous)
    await enter(restored, 'bob')
    await expect(task(restored)).toHaveCount(0)
    assert.deepEqual(await rows(restored), [pending])
    assert.equal(provider.writes.length, 0)
    console.log(
      'PASS rolling back both builds kept the offline edit private after another login'
    )

    // vx-bot/NOTE: Keep a stale tab build on the same cookie and database.
    // An old API cannot establish the role needed to open the new editor.
    await restored.close()
    const mixed = await visit(candidate)
    await expect(button(mixed, 'Check session')).toBeVisible()
    await expect(field(mixed)).toHaveCount(0)
    await expect(task(mixed)).toHaveCount(0)
    assert.deepEqual(await rows(mixed), [pending])
    await mixed.close()
    console.log(
      'PASS the new web build withheld the editor when the old service supplied no role'
    )

    const owner = await visit(previous)
    await open(owner, 'bob')
    await button(owner, 'Sign out').click()
    await loggedOut(owner)
    const before = provider.keyFetches()
    assert(before > 0)
    provider.rotate()
    provider.drop()
    provider.next('subject-01')
    // vx-bot/NOTE: Take this browser offline on the first lost receipt.
    // Replaying against a new process must consult the persisted receipt.
    const lost = owner.waitForResponse(
      r => r.url() === endpoint && r.status() === 503
    )
    await button(owner, 'Sign in').click()
    await lost
    await context.setOffline(true)
    assert(provider.lost && provider.keyFetches() > before)
    assert.deepEqual(await rows(owner), [pending])
    assert.equal(provider.writes.length, 1)
    verifyReceipt(folder, operation)
    await owner.close()
    console.log(
      'PASS Go refreshed the issuer key and committed once before the simulated lost reply'
    )

    await upgrade()
    await context.setOffline(false)
    const final = await visit(candidate)
    await enter(final, 'alice')
    await expect(task(final)).toBeVisible()
    const snapshots = await rows(final)
    assert.equal(snapshots.length, 1)
    assert.deepEqual(snapshots[0].scope, pending.scope)
    assert.deepEqual(snapshots[0].queue, [])
    assert.equal(snapshots[0].cursor, 1)
    assert.deepEqual(
      writes.map(r => r.status()),
      [503, 200]
    )
    assert.equal(provider.writes.length, 2)
    assert.equal(provider.writes[0], provider.writes[1])
    assert.equal(JSON.parse(provider.writes[0]).operation_id, operation)
    verifyReceipt(folder, operation)
    assert.deepEqual(errors, [])
    assert.equal(provider.check(), 5)
    console.log(
      'PASS fresh sign-in after re-upgrade replayed the same operation with one SQLite change, one receipt and an empty queue'
    )
  } finally {
    await context.close()
  }
}
