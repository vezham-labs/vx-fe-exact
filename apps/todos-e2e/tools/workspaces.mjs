import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { controlledBy } from './rollback.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const field = page => page.getByRole('textbox', { name: 'New todo' })
const task = (page, name) => page.getByRole('checkbox', { name, exact: true })
const north = 'Alice · North'
const south = 'Alice · South'
const bob = 'Bob · North'
const status = page => page.locator('.connected__sync [role=status]')
const synced = page => expect(status(page)).toHaveText('Up to date')
const enter = async (page, profile) => {
  await button(page, profile).click()
  await expect(page.getByText(profile, { exact: true })).toBeVisible()
  await synced(page)
}
const leave = async page => {
  await button(page, 'Sign out').click()
  await expect(button(page, north)).toBeEnabled()
  await expect(field(page)).toHaveCount(0)
}
const add = async (page, title) => {
  await field(page).fill(title)
  await button(page, 'Add').click()
  await expect(task(page, title)).toBeVisible()
}
export const workspaceRows = page =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('vx.todos.lab')
        request.onerror = () =>
          reject(new Error('Could not inspect test storage'))
        request.onsuccess = () => {
          const db = request.result
          const read = db
            .transaction('snapshots')
            .objectStore('snapshots')
            .getAll()
          read.onsuccess = () => {
            db.close()
            resolve(read.result)
          }
          read.onerror = () => reject(new Error('Could not read snapshots'))
        }
      })
  )
const verifyLease = async (origin, lab) => {
  const endpoint = origin + '/__vx/todos/session'
  const headers = { 'x-vx-lab': 'todos', 'content-type': 'application/json' }
  const request = {
    method: 'POST',
    headers,
    body: JSON.stringify({ accountId: 'alice', workspaceId: 'north' }),
    redirect: 'error'
  }
  const issue = async () => {
    const response = await fetch(endpoint, request)
    if (!response.ok || response.status !== 200)
      throw new Error('Could not issue test session, HTTP ' + response.status)
    const { ticket } = await response.json()
    const authorization = 'Bearer ' + ticket
    return { ...headers, authorization }
  }
  const read = async (identity, workspace) => {
    const response = await fetch(
      origin + '/api/v1/workspaces/' + workspace + '/changes?after=0',
      {
        headers: identity,
        redirect: 'error'
      }
    )
    await response.body?.cancel()
    return response.status
  }
  const cross = await fetch(endpoint, {
    ...request,
    headers: { ...headers, origin: 'https://example.invalid' }
  })
  assert.equal(cross.status, 403)
  const first = await issue()
  assert.equal(await read(first, 'north'), 200)
  assert.equal(await read(first, 'south'), 403)
  const end = await fetch(endpoint + '/end', {
    ...request,
    headers: first,
    body: '{}'
  })
  assert.equal(end.status, 204)
  assert.equal(await read(first, 'north'), 401)
  lab.lifetime(1)
  const expired = await issue()
  lab.lifetime(300000)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(await read(expired, 'north'), 401)
  console.log(
    'PASS fixture refused a foreign origin, another workspace, signed-out and expired tickets'
  )
}

// vx-bot/NOTE: Pause the actual broker response after it creates a grant.
// The replacement workspace must stay usable when the old request finishes.
const verifyAbandonedSignIn = async (browser, origin, lab, stage) => {
  const session = '/__vx/todos/session'
  const changes = '/api/v1/workspaces/north/changes'
  const pause = stage === 'issue' ? session : changes + '?after=0'
  const grants = () =>
    JSON.parse(readFileSync(lab.file, 'utf8')).flatMap(row =>
      Object.keys(row.workspaces)
    )
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const resume = Promise.withResolvers()
  try {
    const page = await context.newPage()
    let paused
    let reads = 0
    page.on('request', request => {
      if (new URL(request.url()).pathname === changes) reads++
    })
    await page.route(
      origin + pause,
      async route => {
        const response = await route.fetch()
        paused = response.status()
        await resume.promise
        await route.fulfill({ response })
      },
      { times: 1 }
    )
    await page.goto(origin + '/connected#workspaces')
    await button(page, north).click()
    await expect.poll(() => paused).toBe(200)
    assert.deepEqual(grants(), ['north'])
    await page.evaluate(() => {
      location.hash = ''
    })
    await expect(field(page)).toBeVisible()
    await page.evaluate(() => {
      location.hash = 'workspaces'
    })
    await enter(page, south)
    await field(page).fill('South draft')
    resume.resolve()
    await expect.poll(grants).toEqual(['south'])
    assert.equal(reads, stage === 'issue' ? 0 : 1)
    const pull = page.waitForResponse(
      r => new URL(r.url()).pathname === '/api/v1/workspaces/south/changes'
    )
    await button(page, 'Sync now').click()
    assert.equal((await pull).status(), 200)
    await synced(page)
    await expect(field(page)).toHaveValue('South draft')
    await leave(page)
    await expect.poll(grants).toEqual([])
    console.log(
      'PASS abandoned sign-in during',
      stage,
      'released only the old grant'
    )
  } finally {
    resume.resolve()
    await context.close()
  }
}

export const verifyBrowser = async ({ browser, origin, lab }) => {
  await verifyAbandonedSignIn(browser, origin, lab, 'issue')
  await verifyAbandonedSignIn(browser, origin, lab, 'proof')
  await verifyLease(origin, lab)
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(origin + '/connected#workspaces', {
    waitUntil: 'domcontentloaded'
  })
  await enter(page, north)
  await expect(status(page)).toHaveAttribute('data-offline-ready', 'true')
  await context.setOffline(true)
  await add(page, 'Private queue')
  await field(page).fill('Uncommitted draft')
  await leave(page)
  await context.setOffline(false)
  await enter(page, south)
  await expect(field(page)).toHaveValue('')
  await expect(task(page, 'Private queue')).toHaveCount(0)
  await add(page, 'South work')
  await synced(page)
  await leave(page)
  await enter(page, bob)
  await expect(page.getByRole('listitem')).toHaveCount(0)
  assert.equal(
    (await workspaceRows(page)).find(r => r.scope.workspaceId === 'north')
      ?.queue.length,
    1
  )
  console.log(
    'PASS browser kept an offline edit private across two identity switches'
  )
  await leave(page)
  lab.dropNext()
  await enter(page, north)
  await expect(task(page, 'Private queue')).toBeVisible()
  await expect(task(page, 'South work')).toHaveCount(0)
  assert.equal(lab.operations.length, 3)
  assert.equal(lab.operations[1], lab.operations[2])
  await leave(page)
  await enter(page, bob)
  await expect(task(page, 'Private queue')).toBeVisible()
  const books = await workspaceRows(page)
  assert.equal(books.length, 3)
  assert(books.every(s => s.cursor === 1 && s.queue.length === 0))
  assert(!/ticket|Bearer |[a-f0-9]{64}/.test(JSON.stringify(books)))
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    ),
    false
  )
  console.log(
    'PASS browser used three scoped snapshots, one receipt replay and no persistent ticket'
  )
  lab.revoke('bob', 403)
  await button(page, 'Sync now').click()
  await expect(page.getByRole('alert')).toContainText('removed')
  await expect(task(page, 'Private queue')).toHaveCount(0)
  await enter(page, south)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(button(page, north)).toBeVisible()
  await expect(task(page, 'South work')).toHaveCount(0)
  lab.lifetime(2400)
  await enter(page, south)
  await expect(page.getByRole('alert')).toContainText('expired', {
    timeout: 7500
  })
  await expect(task(page, 'South work')).toHaveCount(0)
  lab.lifetime(300000)
  await enter(page, north)
  await expect(task(page, 'Private queue')).toBeVisible()
  await leave(page)
  console.log(
    'PASS browser cleared tasks on membership loss, reload, sign-out and session expiry'
  )
  return {
    page,
    enter: profile => enter(page, profile),
    task: name => task(page, name),
    leave: () => leave(page)
  }
}

// vx-bot/NOTE: Each UI action commits to device storage before the next one starts.
const queueTasks = async (prefix, count, commit) => {
  let pending = 0
  while (pending < count) {
    const next = pending + 1
    pending = await commit(prefix + ' ' + next)
    assert.equal(pending, next)
  }
}

export const measureCatchUp = async ({ browser, origin, lab, mac }) => {
  assert(mac)
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.goto(origin + '/connected#workspaces', {
    waitUntil: 'domcontentloaded'
  })
  await enter(page, north)
  await context.setOffline(true)
  await queueTasks('Browser', 68, async title => {
    await add(page, title)
    return page.getByRole('listitem').count()
  })
  assert.equal((await workspaceRows(page))[0].queue.length, 68)
  const host = await mac.start(true)
  try {
    const account = await host.act('bob-north')
    assert.equal(account.identity, bob, account.message)
    lab.online(false)
    await queueTasks('Desktop', 33, async text => {
      await host.act('new-todo', { op: 'type', text })
      return (await host.act('add')).pending
    })
    assert.equal((await host.act('sync')).pending, 33)
    assert.equal(lab.operations.length, 0)
    console.log('PASS IndexedDB and SQLite held 101 changes while disconnected')
    lab.online(true)
    const start = performance.now()
    await context.setOffline(false)
    await expect(status(page)).toHaveText('Up to date', { timeout: 45000 })
    const webMs = Math.round(performance.now() - start)
    const [flushed] = await workspaceRows(page)
    assert.equal(flushed.cursor, 68)
    assert.equal(flushed.queue.length, 0)

    const resume = performance.now()
    const partial = await host.act('sync')
    assert.equal(partial.pending, 1, partial.message)
    assert.equal(partial.cursor, 100)
    assert.match(partial.message, /Sync again/)
    const done = await host.act('sync')
    const macMs = Math.round(performance.now() - resume)
    assert.equal(done.pending, 0, done.message)
    assert.equal(done.cursor, 101)
    assert.equal(done.items.length, 101)
    assert.equal(lab.operations.length, 101)
    assert.equal(new Set(lab.operations).size, 101)

    const pull = performance.now()
    await button(page, 'Sync now').click()
    await expect(page.getByRole('listitem')).toHaveCount(101)
    await synced(page)
    const pullMs = Math.round(performance.now() - pull)
    const [merged] = await workspaceRows(page)
    assert.equal(merged.cursor, 101)
    assert.equal(merged.queue.length, 0)
    assert.deepEqual(
      Object.keys(merged.rows).sort(),
      done.items.map(row => row.id).sort()
    )
    console.log(
      'PASS browser and Mac converged on 101 IDs, zero pending writes and cursor 101'
    )
    console.log(
      JSON.stringify({ webQueued: 68, macQueued: 33, webMs, macMs, pullMs })
    )
  } finally {
    await host.close()
    await context.close()
  }
}

// vx-bot/NOTE: Exercise both local shells on the same origin, session broker and IndexedDB.
export const verifyWorkspaceRollback = async ({
  browser,
  origin,
  lab,
  releases,
  activate
}) => {
  const context = await browser.newContext()
  const { previous, candidate } = releases
  const title = 'Retain my private edit'
  const open = async release => {
    activate(release)
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.goto(origin + '/connected#workspaces', {
      waitUntil: 'domcontentloaded'
    })
    await expect(button(page, north)).toBeEnabled()
    await expect(field(page)).toHaveCount(0)
    return page
  }
  const ready = async (page, release) => {
    await expect(status(page)).toHaveAttribute('data-offline-ready', 'true')
    await controlledBy(page, release.route)
    console.log('Loaded connected web payload', release.normalized)
  }
  const own = async page =>
    (await workspaceRows(page)).find(
      row =>
        row.scope.accountId === 'alice' && row.scope.workspaceId === 'north'
    )
  try {
    const before = await open(previous)
    await enter(before, north)
    await ready(before, previous)
    await leave(before)
    await before.close()
    const next = await open(candidate)
    await enter(next, north)
    await ready(next, candidate)
    await context.setOffline(true)
    await add(next, title)
    const pending = await own(next)
    assert.equal(pending.queue.length, 1)
    const id = pending.queue[0].operation_id
    assert(id)
    await next.reload({ waitUntil: 'domcontentloaded' })
    await expect(button(next, north)).toBeEnabled()
    await expect(task(next, title)).toHaveCount(0)
    assert.deepEqual(await own(next), pending)
    await next.close()
    console.log(
      'PASS candidate retained the private queue through offline reload and required sign-in'
    )
    await context.setOffline(false)
    const restored = await open(previous)
    await enter(restored, bob)
    await ready(restored, previous)
    await expect(task(restored, title)).toHaveCount(0)
    await leave(restored)
    await enter(restored, south)
    await expect(task(restored, title)).toHaveCount(0)
    await leave(restored)
    assert.deepEqual(await own(restored), pending)
    assert.deepEqual(lab.operations, [])
    console.log(
      'PASS restored web client isolated the pending edit from another account and workspace'
    )
    lab.dropNext()
    await enter(restored, north)
    await expect(task(restored, title)).toBeVisible()
    assert.deepEqual(lab.operations, [id, id])
    const sent = await own(restored)
    assert.equal(sent.cursor, 1)
    assert.deepEqual(sent.queue, [])
    await leave(restored)
    await enter(restored, bob)
    await expect(task(restored, title)).toHaveCount(1)
    await leave(restored)
    await restored.close()
    const updated = await open(candidate)
    await enter(updated, north)
    await ready(updated, candidate)
    await expect(task(updated, title)).toHaveCount(1)
    assert.deepEqual(await own(updated), sent)
    assert.deepEqual(lab.operations, [id, id])
    console.log(
      'PASS restored browser retried the original ID once and upgrading again did not resend it'
    )
  } finally {
    await context.close()
  }
}
