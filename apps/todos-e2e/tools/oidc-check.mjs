import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

import {
  button,
  checkScreen,
  field,
  open,
  rows,
  verifyReceipt,
  verifyStorage
} from './account-check.mjs'

const loggedOut = async page => expect(button(page, 'Sign in')).toBeVisible()
const exit = async page => {
  await button(page, 'Sign out').click()
  await loggedOut(page)
}
const reject = async (page, origin, provider, fault) => {
  const before = provider.check()
  provider.next(fault === 'unknown' ? 'unknown' : 'subject-01', fault)
  await page.goto(origin + '/connected#account/north')
  await loggedOut(page)
  const response = page.waitForResponse(
    r => r.url() === origin + '/auth/failed/north',
    { timeout: 10000 }
  )
  await button(page, 'Sign in').click()
  const result = await response
  await expect(
    page.getByRole('link', { name: 'Return to Todos' })
  ).toHaveAttribute('href', '/connected#account/north')
  assert(page.url() === origin + '/auth/failed/north')
  assert.equal(result.status(), 403)
  assert.equal(result.headers()['cache-control'], 'no-store')
  assert.equal(provider.check(), before + (fault === 'state' ? 0 : 1))
}
const validateSession = async (page, origin, provider) => {
  const context = page.context()
  const cookies = await context.cookies(origin)
  const cookie = cookies.find(c => c.name === '__Host-vx-todos')
  assert(
    cookie &&
      cookie.httpOnly &&
      cookie.secure &&
      cookie.sameSite === 'Lax' &&
      cookie.path === '/'
  )
  assert(!cookies.some(c => c.name === '__Host-vx-todos-login'))
  await verifyStorage(page, provider)
  provider.check()
}

// vx-bot/NOTE: The session remains valid in South when North changes.
// Neither a focus event nor a manual sync should be needed to hide North.
const checkIdleAccess = async (page, provider, title) => {
  const stored = await rows(page)
  const attempts = provider.writes.length
  const check = button(page, 'Check session')
  const viewClosed = async () => {
    await expect(check).toBeVisible({ timeout: 41000 })
    await expect(field(page)).toHaveCount(0)
    await expect(page.getByText(title, { exact: true })).toHaveCount(0)
    await expect(button(page, 'Refresh')).toHaveCount(0)
    assert.equal(provider.writes.length, attempts)
    assert.deepEqual(await rows(page), stored)
    await validateSession(page, new URL(page.url()).origin, provider)
  }
  await field(page).fill('Unsubmitted editor text')
  provider.policy('reader')
  await viewClosed()
  await check.click()
  await expect(page.getByText('Read only', { exact: true })).toBeVisible()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  provider.policy('')
  await viewClosed()
  await check.click()
  await expect(
    page.getByText('Access to this workspace was denied.')
  ).toBeVisible()
  provider.policy()
  await exit(page)
  console.log(
    'PASS an idle role downgrade closed the editor and removal hid the reader without writes or local changes'
  )
}

export const checkOidc = async ({ browser, origin, provider, folder }) => {
  const context = await browser.newContext()
  const errors = []
  context.on('page', page => {
    page.setDefaultTimeout(12000)
    page.on('pageerror', e => errors.push(e.name))
  })
  const page = await context.newPage()
  const north = origin + '/connected#account/north'
  const title = 'Pending across the provider redirect'
  const saved = page.getByRole('checkbox', { name: title, exact: true })
  const enter = async (who, workspace = 'north') => {
    provider.next(who === 'alice' ? 'subject-01' : 'subject-02')
    const before = provider.check()
    await loggedOut(page)
    await button(page, 'Sign in').click()
    await expect(
      page.getByText(who + ' · ' + workspace, { exact: true })
    ).toBeVisible({ timeout: 10000 })
    assert(page.url() === origin + '/connected#account/' + workspace)
    assert.equal(provider.check(), before + 1)
    await validateSession(page, origin, provider)
  }
  try {
    for (const fault of [
      'state',
      'signature',
      'issuer',
      'audience',
      'party',
      'nonce',
      'expired',
      'unknown'
    ]) {
      await reject(page, origin, provider, fault)
      assert(
        !(await context.cookies(origin)).some(c => c.name === '__Host-vx-todos')
      )
    }
    assert.equal(provider.writes.length, 0)
    console.log(
      'PASS Go refused eight invalid or unassigned provider logins before creating a session'
    )
    await page.goto(origin + '/connected#account/south')
    await enter('alice', 'south')
    await exit(page)
    await page.goto(north)
    await enter('alice')
    await open(page, 'alice')
    console.log(
      'PASS discovery, single-use code exchange, S256, signed ID token and workspace return in Chromium'
    )
    await context.setOffline(true)
    await field(page).fill(title)
    await button(page, 'Add').click()
    await expect(saved).toBeVisible()
    const pending = (await rows(page)).find(
      r => r.scope.workspaceId === 'north'
    )
    assert.equal(pending.queue.length, 1)
    const operation = pending.queue[0].operation_id
    assert(operation)
    provider.policy('reader')
    await context.setOffline(false)
    await button(page, 'Check session').click()
    await expect(page.getByText('Read only', { exact: true })).toBeVisible()
    await expect(page.getByText(title, { exact: true })).toHaveCount(0)
    assert.equal(provider.writes.length, 0)
    assert.deepEqual(
      (await rows(page)).find(r => r.scope.workspaceId === 'north'),
      pending
    )
    await exit(page)
    provider.policy()
    console.log(
      'PASS downgrading the offline editor stopped the pending POST before upload'
    )
    await enter('bob')
    await open(page, 'bob')
    await expect(saved).toHaveCount(0)
    assert.equal(provider.writes.length, 0)
    assert.deepEqual(
      (await rows(page)).find(
        r => r.scope.workspaceId === 'north' && r.scope.accountId === 'alice'
      ),
      pending
    )
    await exit(page)
    console.log(
      'PASS switching from Alice to Bob left the queued operation private'
    )
    provider.policy('')
    provider.next('subject-01')
    await button(page, 'Sign in').click()
    await expect(
      page.getByText('Access to this workspace was denied.')
    ).toBeVisible()
    await expect(field(page)).toHaveCount(0)
    assert.equal(provider.writes.length, 0)
    await exit(page)
    provider.policy('reader')
    await enter('alice')
    const readOnly = page.getByText('Read only', { exact: true })
    await expect(readOnly).toBeVisible()
    await expect(field(page)).toHaveCount(0)
    await expect(page.getByText(title, { exact: true })).toHaveCount(0)
    await expect(button(page, 'Add')).toHaveCount(0)
    assert.deepEqual(
      (await rows(page)).find(
        r => r.scope.workspaceId === 'north' && r.scope.accountId === 'alice'
      ),
      pending
    )
    assert.equal(provider.writes.length, 0)
    await exit(page)
    console.log(
      'PASS the reader view withheld offline edits and preserved the original queue'
    )
    provider.policy()
    provider.drop()
    await enter('alice')
    await open(page, 'alice')
    await expect(saved).toBeVisible()
    assert(provider.lost)
    assert.equal(provider.writes.length, 2)
    assert.equal(provider.writes[0], provider.writes[1])
    assert.equal(JSON.parse(provider.writes[0]).operation_id, operation)
    verifyReceipt(folder, operation)
    await verifyStorage(page, provider)
    console.log(
      'PASS revoked membership held the queue and a lost reply retried the original ID with one SQLite receipt'
    )
    await checkIdleAccess(page, provider, title)
    await enter('alice')
    await open(page, 'alice')
    provider.policy('reader')
    await button(page, 'Sync now').click()
    await button(page, 'Check session').click()
    await expect(readOnly).toBeVisible()
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    await expect(page.getByText('1 item left', { exact: true })).toBeVisible()
    await expect(field(page)).toHaveCount(0)
    await expect(saved).toHaveCount(0)
    await checkScreen(page, 'workspace reader')
    provider.policy('')
    await button(page, 'Refresh').click()
    await expect(
      page.getByText('Access to this workspace was denied.')
    ).toBeVisible()
    await expect(saved).toHaveCount(0)
    await exit(page)
    await page.reload()
    await loggedOut(page)
    assert(
      !(await context.cookies(origin)).some(c => c.name === '__Host-vx-todos')
    )
    provider.policy()
    provider.next('subject-01', 'short')
    await button(page, 'Sign in').click()
    await open(page, 'alice')
    await expect(saved).toBeVisible()
    await context.setOffline(true)
    await expect(button(page, 'Check session')).toBeVisible({ timeout: 10000 })
    await expect(field(page)).toHaveCount(0)
    await expect(saved).toHaveCount(0)
    await context.setOffline(false)
    await expect(async () => {
      const state = await page.evaluate(async () => {
        const response = await fetch('/auth/session', {
          cache: 'no-store',
          redirect: 'error'
        })
        if (!response.ok || response.headers.get('Exact-Login') !== 'none')
          throw new Error('Go did not confirm expiry')
        return (await response.json()).state
      })
      assert.equal(state, 'signed-out')
    }).toPass({ timeout: 3000 })
    await button(page, 'Check session').click()
    await loggedOut(page)
    assert.equal(provider.writes.length, 2)
    console.log(
      'PASS a six-second provider session hid the cached editor while offline and expired on Go'
    )
    assert.deepEqual(errors, [])
    provider.check()
    console.log(
      'PASS revocation hid cached tasks and sign-out removed the session across reload'
    )
  } finally {
    await context.close()
  }
}
