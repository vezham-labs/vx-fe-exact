import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { join } from 'node:path'

import { recoverInterrupted } from './interrupted.mjs'
import { validate, writeDatabase } from './migrate.mjs'
import { exportWeb, importWeb } from './web-copy.mjs'

const north = 'alice-north'
const south = 'alice-south'
const bob = 'bob-north'
const title = 'Alice pending'
const timeout = 20000
const test = (page, key) => page.getByTestId(key)
const counts = async (page, left, queued, cursor) => {
  await expect(test(page, 'count')).toHaveText(
    left + ' left · ' + queued + ' queued · revision ' + cursor,
    { timeout }
  )
  await expect(test(page, 'ready')).toBeVisible({ timeout })
}
const signedOut = async page => {
  await expect(test(page, 'signed-out')).toBeVisible({ timeout })
  await expect(test(page, 'new-todo')).toHaveCount(0)
  await expect(test(page, 'account')).toHaveCount(0)
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
}
const enter = async (page, name) => {
  await test(page, name).click()
  await expect(test(page, 'account')).toHaveText(
    name === north
      ? 'Alice · North'
      : name === south
        ? 'Alice · South'
        : 'Bob · North',
    { timeout }
  )
  await expect(test(page, 'new-todo')).toHaveValue('')
}
const leave = async page => {
  await test(page, 'sign-out').click()
  await signedOut(page)
}
const add = async (page, text) => {
  await test(page, 'new-todo').fill(text)
  await test(page, 'add').click()
  await expect(page.getByText(text, { exact: true })).toBeVisible({ timeout })
}
const restoredSync = async (page, profile) => {
  await page.getByRole('button', { name: profile, exact: true }).click()
  await expect(page.locator('.connected__sync [role=status]')).toHaveText(
    'Up to date',
    { timeout }
  )
  await expect(
    page.getByRole('checkbox', { name: title, exact: true })
  ).toHaveCount(1)
}

const pageFor = async (browser, origin, entries, legacy = false) => {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 360, height: 780 }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(timeout)
  if (entries) {
    await page.goto(origin + '/empty')
    await importWeb(page, entries, legacy)
  }
  await page.goto(origin + (legacy ? '/connected#workspaces' : '/'))
  if (!legacy) await signedOut(page)
  return page
}
export const scope = (entries, account, workspace) => {
  const result = entries.find(
    row => row.id === JSON.stringify([account, workspace])
  )
  assert(result, 'Missing scoped snapshot')
  return validate(result)
}
const privateData = entries => {
  for (const { body } of entries) {
    assert.doesNotMatch(body, /"ticket"|"epoch"|"authorization"|[0-9a-f]{64}/i)
  }
}
// vx-bot/NOTE: Import a Mac queue before Bob signs in. His first visible task must come from the server. His new draft must stay offline for the Mac rollback test.
export const browserDraft = async (origin, entries, shared, hidden, draft) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    const page = await pageFor(browser, origin, entries)
    const absent = text =>
      expect(page.getByText(text, { exact: true })).toHaveCount(0)
    await absent(shared)
    await absent(hidden)
    await enter(page, bob)
    await counts(page, 0, 0, 0)
    await absent(shared)
    await test(page, 'sync').click()
    await counts(page, 1, 0, 1)
    await expect(page.getByText(shared, { exact: true })).toHaveCount(1)
    await absent(hidden)
    await page.context().setOffline(true)
    await add(page, draft)
    await counts(page, 2, 1, 1)
    const result = await exportWeb(page)
    privateData(result)
    assert.equal(result.length, 3)
    for (const workspace of ['north', 'south'])
      assert.deepEqual(
        scope(result, 'alice', workspace),
        scope(entries, 'alice', workspace)
      )
    const pending = scope(result, 'bob', 'north')
    assert.equal(pending.queue.length, 1)
    assert.equal(pending.queue[0].title, draft)
    assert.equal(pending.cursor, 1)
    return result
  } finally {
    await browser.close()
  }
}

// vx-bot/NOTE: Hold the successful reply until local sign-out, then allow the old request to finish.
const lateReceipt = async (page, accounts) => {
  await add(page, 'Late receipt')
  await counts(page, 2, 1, 1)
  const pending = scope(await exportWeb(page), 'alice', 'south')
  const id = pending.queue[0].operation_id
  const baseline = accounts.operations.length
  const release = Promise.withResolvers()
  let accepted = false
  await page.route(
    '**/api/v1/workspaces/south/mutations',
    async route => {
      const response = await route.fetch({ maxRetries: 0, timeout: 10000 })
      accepted = response.status() === 200
      await release.promise
      await route.fulfill({ response })
    },
    { times: 1 }
  )
  try {
    await test(page, 'sync').click()
    await expect.poll(() => accepted, { timeout: 5000 }).toBe(true)
    await test(page, 'sign-out').click()
    await expect(test(page, 'choose')).toBeVisible({ timeout: 5000 })
    await expect(test(page, 'new-todo')).toHaveCount(0)
  } finally {
    release.resolve()
  }
  await signedOut(page)
  assert.deepEqual(scope(await exportWeb(page), 'alice', 'south'), pending)
  await enter(page, bob)
  await expect(page.getByText('Late receipt', { exact: true })).toHaveCount(0)
  await leave(page)
  await enter(page, south)
  await counts(page, 2, 1, 1)
  await test(page, 'sync').click()
  await counts(page, 2, 0, 2)
  assert.deepEqual(accounts.operations.slice(baseline), [id, id])
  console.log(
    'PASS web ignored a reply after sign-out and retried only under the original identity'
  )
}

export const workspaceWeb = async (folder, lab) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  const { accounts, origin } = lab
  const file = name => join(folder, name + '.sqlite')
  try {
    const page = await pageFor(browser, origin)
    const sync = () => test(page, 'sync').click()
    await enter(page, north)
    await page.context().setOffline(true)
    await add(page, title)
    await counts(page, 1, 1, 0)
    await test(page, 'new-todo').fill('Never carry this text')
    await leave(page)
    await page.context().setOffline(false)
    const pending = await exportWeb(page)
    const served = accounts.invalidateNextFirstPage()
    await test(page, north).click()
    await expect(test(page, 'message')).toHaveText(
      'Unable to open this workspace.'
    )
    served()
    await signedOut(page)
    assert.deepEqual(await exportWeb(page), pending)
    assert.equal(accounts.operations.length, 0)
    console.log(
      'PASS web denied an invalid access page and preserved the private queue'
    )
    await enter(page, bob)
    await counts(page, 0, 0, 0)
    await sync()
    await expect(test(page, 'message')).toHaveText('Sync finished.', {
      timeout
    })
    assert.equal(accounts.operations.length, 0)
    await leave(page)
    await enter(page, south)
    await counts(page, 0, 0, 0)
    await add(page, 'South only')
    await sync()
    await counts(page, 1, 0, 1)
    await leave(page)
    await enter(page, north)
    await counts(page, 1, 1, 0)
    await expect(page.getByText('South only', { exact: true })).toHaveCount(0)
    const initial = scope(await exportWeb(page), 'alice', 'north')
    const operation = initial.queue[0].operation_id
    console.log(
      'PASS web offline sign-out cleared the draft and separated accounts and workspaces'
    )

    for (const code of [403, 401]) {
      accounts.revoke('alice', code)
      await sync()
      await signedOut(page)
      await expect(test(page, 'message')).toHaveText(
        code === 401
          ? 'Session ended. Sign in again.'
          : 'Workspace access removed.'
      )
      assert.deepEqual(scope(await exportWeb(page), 'alice', 'north'), initial)
      await enter(page, north)
      await counts(page, 1, 1, 0)
    }
    await leave(page)
    accounts.lifetime(3000)
    await enter(page, north)
    accounts.lifetime(300000)
    await signedOut(page)
    await expect(test(page, 'message')).toContainText('Session expired')
    await page.reload()
    await signedOut(page)
    await enter(page, north)
    await counts(page, 1, 1, 0)
    console.log(
      'PASS web 403, 401, automatic expiry and restart protected the pending operation'
    )

    accounts.dropNext()
    await sync()
    await expect(test(page, 'message')).toContainText('Sync unavailable', {
      timeout
    })
    assert.equal(accounts.operations.at(-1), operation)
    const accepted = accounts.operations.length
    const before = await exportWeb(page)
    privateData(before)
    assert.deepEqual(scope(before, 'alice', 'north'), initial)
    await page.context().close()
    writeDatabase(file('current'), before)
    const restored = recoverInterrupted(
      file('current'),
      file('restore'),
      'rollback'
    )
    const old = await pageFor(browser, origin, restored.entries, true)
    await expect(
      old.getByRole('button', { name: 'Bob · North', exact: true })
    ).toBeVisible({ timeout })
    await expect(old.getByText(title, { exact: true })).toHaveCount(0)
    const sent = accounts.invalidateNextFirstPage()
    await old
      .getByRole('button', { name: 'Alice · North', exact: true })
      .click()
    await expect(old.getByRole('alert')).toContainText(
      'Unable to open this workspace.'
    )
    sent()
    await expect(old.getByText(title, { exact: true })).toHaveCount(0)
    assert.deepEqual(
      scope(await exportWeb(old, true), 'alice', 'north'),
      initial
    )
    assert.equal(accounts.operations.length, accepted)
    console.log(
      'PASS React rollback refused an invalid access page without replaying the write'
    )
    await restoredSync(old, 'Bob · North')
    assert.equal(accounts.operations.length, accepted)
    assert.deepEqual(
      scope(await exportWeb(old, true), 'alice', 'north'),
      initial
    )
    await old.getByRole('button', { name: 'Sign out', exact: true }).click()
    await restoredSync(old, 'Alice · North')
    await expect
      .poll(
        async () =>
          scope(await exportWeb(old, true), 'alice', 'north').queue.length,
        { timeout }
      )
      .toBe(0)
    assert.deepEqual(accounts.operations.slice(accepted), [operation])
    const back = await exportWeb(old, true)
    privateData(back)
    assert.equal(back.length, 3)
    await old.context().close()
    writeDatabase(file('returned'), back, 1)
    const upgraded = recoverInterrupted(
      file('returned'),
      file('again'),
      'upgrade'
    )
    const last = await pageFor(browser, origin, upgraded.entries)
    await enter(last, north)
    await counts(last, 1, 0, 1)
    await test(last, 'sync').click()
    await expect(test(last, 'message')).toHaveText('Sync finished.', {
      timeout
    })
    await counts(last, 1, 0, 1)
    await leave(last)
    await enter(last, south)
    await counts(last, 1, 0, 1)
    await expect(last.getByText('South only', { exact: true })).toBeVisible()
    await expect(last.getByText(title, { exact: true })).toHaveCount(0)
    assert.equal(accounts.operations.length, accepted + 1)
    console.log(
      'PASS web SQLite rollback, React replay, three scoped snapshots and upgrade without duplicate writes'
    )
    await lateReceipt(last, accounts)
  } finally {
    await browser.close()
  }
}
