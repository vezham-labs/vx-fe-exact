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

const title = 'Offline edit before provider sign-out'
const task = page => page.getByRole('checkbox', { name: title, exact: true })
const active = async (page, user) => {
  const state = await page.evaluate(async () => {
    const result = await fetch('/auth/session', {
      cache: 'no-store',
      redirect: 'error'
    })
    if (!result.ok) throw new Error('Session check failed')
    return [
      result.status,
      result.headers.get('Vx-Session-Recheck'),
      (await result.json()).subject
    ]
  })
  assert.deepEqual(state, [200, '1', user])
}

export const verifyProviderLogout = async ({
  browser,
  origin,
  provider,
  folder,
  restart
}) => {
  const contexts = []
  const errors = []
  const enter = async (page, user) => {
    await expect(button(page, 'Sign in')).toBeVisible()
    provider.next(user === 'alice' ? 'subject-01' : 'subject-02')
    await button(page, 'Sign in').click()
    await open(page, user)
    await active(page, user)
    await verifyStorage(page, provider)
  }
  const visit = async user => {
    const context = await browser.newContext()
    contexts.push(context)
    context.setDefaultTimeout(12000)
    context.on('weberror', error => errors.push(error.error().name))
    const page = await context.newPage()
    await page.goto(origin + '/connected#account/north')
    await enter(page, user)
    return page
  }
  try {
    const first = await visit('alice')
    const second = await visit('alice')
    const sid = provider.session()
    const bob = await visit('bob')
    const sub = 'subject-01'
    for (const fault of [
      'signature',
      'issuer',
      'audience',
      'expired',
      'future',
      'stale',
      'nonce',
      'missingId',
      'event',
      'blankSession'
    ]) {
      assert.equal(
        await provider.notification({ sub, sid }, fault)(),
        400,
        fault
      )
    }
    assert.equal(await provider.notification({})(), 400)
    assert.equal(await provider.notification({ sub: 'subject-02', sid })(), 200)
    await active(first, 'alice')
    await active(second, 'alice')
    await active(bob, 'bob')
    console.log(
      'PASS eleven invalid notifications and a mismatched session and subject left all three logins intact'
    )

    const draft = 'Retain my unsaved input'
    await field(first).fill(draft)
    const initialRows = await rows(first)
    const idleRead = first.waitForResponse(
      response =>
        response.url() ===
          origin + '/api/v1/workspaces/north/changes?after=0' &&
        response.request().method() === 'GET',
      { timeout: 41000 }
    )
    const signOutOne = provider.notification({ sid })
    assert.equal(await signOutOne(), 200)
    // vx-bot/NOTE: Only the idle tab's own timer may notice this logout.
    const [read] = await Promise.all([
      idleRead,
      expect(button(second, 'Check session')).toBeVisible({ timeout: 41000 })
    ])
    assert.equal(read.status(), 200)
    assert.equal(read.headers()['vx-workspace-role'], 'editor')
    await expect(field(first)).toHaveValue(draft)
    assert.deepEqual(await rows(first), initialRows)
    assert.equal(provider.writes.length, 0)
    console.log(
      'PASS the other active editor kept its unsaved input during a read-only access check'
    )
    await expect(field(second)).toHaveCount(0)
    await active(first, 'alice')
    await active(bob, 'bob')
    await button(second, 'Check session').click()
    await enter(second, 'alice')
    assert.equal(await signOutOne(), 200)
    await active(second, 'alice')
    console.log(
      'PASS session-specific logout closed only the idle matching editor and a retry spared its replacement'
    )

    await first.context().setOffline(true)
    await field(first).fill(title)
    await button(first, 'Add').click()
    await expect(task(first)).toBeVisible()
    const [pending] = await rows(first)
    assert.equal(pending.queue.length, 1)
    const id = pending.queue[0].operation_id
    assert(id)
    const signOutAll = provider.notification({ sub })
    assert.equal(await signOutAll(), 200)
    await second.reload()
    await expect(button(second, 'Sign in')).toBeVisible()
    await first.context().setOffline(false)
    await expect(button(first, 'Check session')).toBeVisible()
    await expect(task(first)).toHaveCount(0)
    assert.deepEqual(await rows(first), [pending])
    assert.equal(provider.writes.length, 0)
    await active(bob, 'bob')
    console.log(
      'PASS subject logout blocked both Alice sessions before upload, preserved her queue and kept Bob signed in'
    )

    await button(first, 'Check session').click()
    await enter(first, 'alice')
    await expect(task(first)).toBeVisible()
    assert.equal(provider.writes.length, 1)
    assert.equal(JSON.parse(provider.writes[0]).operation_id, id)
    verifyReceipt(folder, id)
    await restart()
    await first.reload()
    await enter(first, 'alice')
    assert.equal(await signOutAll(), 200)
    await active(first, 'alice')
    await expect(task(first)).toBeVisible()
    assert.deepEqual((await rows(first))[0].queue, [])
    assert.equal(provider.writes.length, 1)
    verifyReceipt(folder, id)
    await verifyStorage(first, provider)
    assert.equal(provider.check(), 6)
    assert.deepEqual(errors, [])
    console.log(
      'PASS Go remembered a delivered logout after restart and the owner recovered the pending edit exactly once'
    )
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
}
