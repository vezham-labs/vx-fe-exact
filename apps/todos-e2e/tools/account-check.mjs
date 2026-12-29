import { expect } from '@playwright/test'
import axe from 'axe-core'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { inspect } from '../../../vx/tools/release/inspect-page.mjs'

export const checkScreen = async (page, state) => {
  if (!(await page.evaluate(() => Boolean(window.axe))))
    await page.addScriptTag({ content: axe.source })
  const failures = []
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      const result = await inspect(page, state)
      if (
        result.overflow ||
        result.violations.length ||
        result.incomplete.length
      )
        failures.push({ width, colorScheme, ...result })
    }
  }
  if (failures.length)
    console.log('Account accessibility failures', JSON.stringify(failures))
  assert.deepEqual(failures, [])
  console.log(
    'PASS account accessibility',
    state,
    'at 320 and 1366 pixels in light and dark mode'
  )
}

export const button = (page, name) =>
  page.getByRole('button', { name, exact: true })
export const field = page => page.getByRole('textbox', { name: 'New todo' })
const synced = page =>
  expect(page.locator('.connected__sync [role=status]')).toHaveText(
    'Up to date',
    { timeout: 15000 }
  )
const title = 'Alice pending in North'
const saved = page => page.getByRole('checkbox', { name: title, exact: true })
export const open = async (page, account) => {
  await expect(
    page.getByText(account + ' · north', { exact: true })
  ).toBeVisible()
  await synced(page)
}
export const rows = page =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('vx.todos.account')
        request.onerror = () =>
          reject(new Error('Account database unavailable'))
        request.onsuccess = () => {
          const db = request.result
          const all = db
            .transaction('snapshots')
            .objectStore('snapshots')
            .getAll()
          all.onsuccess = () => {
            db.close()
            resolve(all.result)
          }
          all.onerror = () => reject(new Error('Account snapshots unavailable'))
        }
      })
  )

// vx-bot/NOTE: Emulate an external sign-in callback replacing the cookie
// without a BroadcastChannel message to the tab holding a pending write.
export const replaceLogin = page =>
  page.evaluate(async () => {
    for (const action of ['out', 'in']) {
      const session = await fetch('/auth/session', { cache: 'no-store' })
      if (!session.ok) throw new Error('Missing test account')
      const result = await fetch('/auth/sign-' + action, {
        method: 'POST',
        headers: {
          'Exact-Login': session.headers.get('Exact-Login'),
          'X-Exact-Account': action === 'in' ? 'exactSignIn' : 'exactSignOut',
          'Content-Type': 'application/json'
        },
        body: '{}'
      })
      if (!result.ok) throw new Error('Test account change failed')
    }
  })

export const verifyStorage = async (page, server) => {
  const surfaces = await page.evaluate(async () => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    cookie: document.cookie,
    resources: performance.getEntriesByType('resource').map(e => e.name),
    cached: await Promise.all(
      (await caches.keys()).map(async name => {
        const cache = await caches.open(name)
        return (await cache.keys()).map(item => item.url)
      })
    )
  }))
  assert(!surfaces.cookie.includes('__Host-vx-todos'))
  assert(!server.hasSecret(JSON.stringify([surfaces, await rows(page)])))
  assert(!surfaces.cached.flat().some(url => /\/(?:auth|api)\//.test(url)))
}

export const verifyReceipt = (folder, operation) => {
  const db = new DatabaseSync(
    join(folder, 'test.db.workspaces', 'north.sqlite'),
    { readOnly: true }
  )
  try {
    assert.equal(db.prepare('SELECT count(*) n FROM changes').get().n, 1)
    assert.equal(db.prepare('SELECT count(*) n FROM operations').get().n, 1)
    assert.equal(
      db.prepare('SELECT id FROM operations').get().id,
      'alice:' + operation
    )
  } finally {
    db.close()
  }
}

const checkBadResponses = async (page, server) => {
  for (const failure of [
    'missing generation',
    'missing lifetime',
    'invalid lifetime',
    'cacheable session',
    'changed login',
    'invalid role',
    'missing role'
  ]) {
    const apiCalls = server.apiCalls
    const verified = server.failNext(failure)
    await page.reload()
    await expect(button(page, 'Check session')).toBeVisible()
    await expect(field(page)).toHaveCount(0)
    verified()
    assert.equal(
      server.apiCalls,
      apiCalls +
        (failure === 'changed login' || failure.endsWith(' role') ? 1 : 0)
    )
  }
  console.log(
    'PASS missing or invalid roles, absent account headers and a changed login withheld private snapshots'
  )
}

// vx-bot/NOTE: Fulfil every request locally. Neither reserved test hostname
// should receive network traffic, even when a build explicitly opts in.
const checkOrigin = async (browser, bundle) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const allowed = 'https://todos-stage.invalid'
  const other = 'https://other-stage.invalid'
  const seen = []
  await context.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin !== allowed && origin !== other) return route.abort()
    if (pathname === '/connected')
      return route.fulfill({ contentType: 'text/html', body: bundle.shell })
    if (bundle.assets.includes(pathname))
      return route.fulfill({ path: join(bundle.root, pathname) })
    if (pathname === '/auth/session') {
      seen.push(origin)
      return route.fulfill({
        json: { state: 'signed-out', subject: '', error: '' },
        headers: { 'exact-login': 'none', 'cache-control': 'no-store' }
      })
    }
    return route.fulfill({ status: 404 })
  })
  const page = await context.newPage()
  const configured = process.env.V_TODOS_ACCOUNT_ORIGIN === allowed
  for (const site of [other, allowed]) {
    await page.goto(site + '/connected#account/north')
    if (configured && site === allowed)
      await expect(button(page, 'Sign in')).toBeVisible()
    else
      await expect(
        page.getByText('This workspace is unavailable.')
      ).toBeVisible()
  }
  assert.deepEqual(seen, configured ? [allowed] : [])
  await context.close()
  console.log(
    'PASS HTTPS account requests on reserved origins',
    configured ? 'only for the pinned origin' : 'disabled by default'
  )
}

export const checkAccounts = async ({
  bundle,
  browser,
  origin,
  lab,
  server,
  folder
}) => {
  await checkOrigin(browser, bundle)
  const context = await browser.newContext()
  const page = await context.newPage()
  const url = origin + '/connected#account/north'
  const errors = []
  page.on('pageerror', error => errors.push(error.name))
  await page.goto(origin + '/connected#account/' + 'n'.repeat(63))
  await expect(button(page, 'Sign in')).toBeVisible()
  await checkScreen(page, 'signed out with longest workspace ID')
  await page.goto(url)
  await button(page, 'Sign in').click({ timeout: 7000 })
  await open(page, 'alice')
  await checkScreen(page, 'empty')
  const cookies = await context.cookies()
  const session = cookies.find(c => c.name === '__Host-vx-todos')
  assert(
    session?.secure &&
      session.httpOnly &&
      session.sameSite === 'Lax' &&
      session.path === '/'
  )
  await verifyStorage(page, server)
  const calls = server.apiCalls
  const mismatch = await page.evaluate(async () => {
    const reply = await fetch('/api/v1/workspaces/north/changes?after=0')
    if (reply.status !== 409)
      throw new Error('Server accepted a missing login generation')
    return [reply.status, reply.headers.get('Exact-Login'), await reply.text()]
  })
  assert.deepEqual(mismatch, [409, 'changed', ''])
  assert.equal(server.apiCalls, calls)
  console.log(
    'PASS same-origin sign-in, HttpOnly cookie and rejected missing generation before Go'
  )

  await context.setOffline(true)
  await field(page).fill(title)
  await checkScreen(page, 'offline draft')
  await button(page, 'Add').click()
  await expect(saved(page)).toBeVisible()
  const [pending] = await rows(page)
  assert.equal(pending.scope.accountId, 'alice')
  assert.equal(pending.queue.length, 1)
  const id = pending.queue[0].operation_id
  const methods = []
  page.on('request', request => {
    if (request.url().startsWith(origin + '/api/v1/workspaces/north/'))
      methods.push(request.method())
  })
  const invalidServed = lab.invalidateNextFirstPage()
  server.choose('bob')
  await context.setOffline(false)
  await expect.poll(() => server.writes.length).toBe(1)
  await synced(page)
  invalidServed()
  assert.deepEqual(methods.slice(0, 3), ['GET', 'GET', 'POST'])
  verifyReceipt(folder, id)
  await checkScreen(page, 'synced task')
  await verifyStorage(page, server)
  console.log(
    'PASS invalid access page held the edit until a valid read, then Go committed once'
  )

  await replaceLogin(page)
  await context.setOffline(true)
  await field(page).fill('Alice private draft')
  await button(page, 'Add').click()
  await expect(
    page.getByRole('checkbox', { name: 'Alice private draft' })
  ).toBeVisible()
  methods.length = 0
  assert.equal(server.rejected, 1)
  await context.setOffline(false)
  await expect(button(page, 'Check session')).toBeVisible()
  await checkScreen(page, 'session changed')
  assert.equal(server.rejected, 2)
  assert.deepEqual(methods, ['GET'])
  assert.deepEqual(server.writes, ['alice'])
  const [held] = await rows(page)
  assert.equal(held.queue.length, 1)
  await button(page, 'Check session').click()
  await open(page, 'bob')
  await expect(
    page.getByText('Alice private draft', { exact: true })
  ).toHaveCount(0)
  assert.equal(
    (await rows(page)).find(row => row.scope.accountId === 'bob')?.queue.length,
    0
  )
  console.log(
    'PASS a stale tab could not send an Alice mutation with Bob’s cookie'
  )

  const peer = await context.newPage()
  await field(page).fill('do not discard on same login')
  await peer.goto(url)
  await open(peer, 'bob')
  await expect(field(page)).toHaveValue('do not discard on same login')
  await button(peer, 'Sign out').click()
  await expect(button(peer, 'Sign in')).toBeVisible()
  await expect(button(page, 'Check session')).toBeVisible()
  await expect(field(page)).toHaveCount(0)
  await peer.close()
  console.log(
    'PASS same login preserved a draft and cross-tab sign-out cleared the editor'
  )

  server.choose('alice')
  lab.dropNext()
  await button(page, 'Check session').click()
  await button(page, 'Sign in').click()
  await open(page, 'alice')
  await expect.poll(() => lab.lostReplies).toBe(1)
  await expect.poll(() => lab.operations.length).toBe(3)
  await synced(page)
  assert.deepEqual(lab.operations, [
    id,
    held.queue[0].operation_id,
    held.queue[0].operation_id
  ])
  assert.deepEqual(server.writes, ['alice', 'alice', 'alice'])
  await verifyStorage(page, server)
  const db = new DatabaseSync(
    join(folder, 'test.db.workspaces', 'north.sqlite'),
    { readOnly: true }
  )
  try {
    assert.equal(db.prepare('SELECT count(*) n FROM changes').get().n, 2)
    assert.equal(db.prepare('SELECT count(*) n FROM operations').get().n, 2)
    assert.equal(
      db
        .prepare('SELECT count(*) n FROM operations WHERE id=?')
        .get('alice:' + held.queue[0].operation_id).n,
      1
    )
  } finally {
    db.close()
  }
  console.log(
    'PASS the original owner retried the lost receipt with two total edits and two Go receipts'
  )
  await replaceLogin(page)
  await button(page, 'Sync now').click()
  await expect(button(page, 'Check session')).toBeVisible()
  await expect(field(page)).toHaveCount(0)
  await button(page, 'Check session').click()
  await open(page, 'alice')
  await expect(saved(page)).toBeVisible()
  console.log(
    'PASS a replacement session for the same subject still required a fresh workspace check'
  )
  await context.setOffline(true)
  const privateTask = 'Keep private until membership returns'
  await field(page).fill(privateTask)
  await button(page, 'Add').click()
  await expect(page.getByRole('checkbox', { name: privateTask })).toBeVisible()
  const queued = (await rows(page)).find(r => r.scope.accountId === 'alice')
  assert.equal(queued.queue.length, 1)
  methods.length = 0
  lab.revoke('alice', 403)
  await context.setOffline(false)
  await expect(page.getByRole('alert')).toHaveText(
    'Access to this workspace was removed.'
  )
  await expect(field(page)).toHaveCount(0)
  assert.deepEqual(methods, ['GET'])
  assert.equal(server.writes.length, 3)
  assert.deepEqual(
    (await rows(page)).find(r => r.scope.accountId === 'alice'),
    queued
  )
  await replaceLogin(page)
  await button(page, 'Check session').click()
  await open(page, 'alice')
  await expect.poll(() => server.writes.length).toBe(4)
  await synced(page)
  assert.equal(lab.operations.at(-1), queued.queue[0].operation_id)
  assert.equal(server.writes.at(-1), 'alice')
  console.log(
    'PASS revoked membership prevented upload and preserved the edit for the returning owner'
  )
  await checkBadResponses(page, server)
  await page.goto(origin + '/connected#account/south')
  await expect(page.getByRole('alert')).toHaveText(
    'Access to this workspace was denied.'
  )
  await expect(field(page)).toHaveCount(0)
  await checkScreen(page, 'access denied')
  await button(page, 'Sign out').click()
  await expect(button(page, 'Sign in')).toBeVisible()
  assert(!(await context.cookies()).some(c => c.name === '__Host-vx-todos'))
  assert.deepEqual(errors, [])
  await context.close()
  console.log(
    'PASS wrong workspace refused and account cookie removed on confirmed sign-out'
  )
}
