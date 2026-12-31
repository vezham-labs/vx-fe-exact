import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'

import { webPayload } from '../../../vx/tools/native-kit/web-payload.mjs'

const release = name => {
  const root = process.env[name]
  assert(
    root && isAbsolute(root),
    'Set ' + name + ' to a trusted absolute public directory'
  )
  const { files, normalized } = webPayload(root, 'vezham-todos')
  const routes = files.filter(({ file }) =>
    /^assets\/connected-[\w-]+\.js$/.test(file)
  )
  assert.equal(routes.length, 1, 'Expected one connected route module')
  assert(
    files.some(({ file }) => file === 'todos-offline.js'),
    'Missing offline worker'
  )
  return { root, normalized, route: '/' + routes[0].file, hash: routes[0].raw }
}

export const rollbackBuilds = () => {
  const previous = release('TODO_ROLLBACK_PUBLIC')
  const candidate = release('TODO_CANDIDATE_PUBLIC')
  assert.notEqual(
    previous.hash,
    candidate.hash,
    'Use distinct connected route builds'
  )
  assert.notEqual(
    previous.route,
    candidate.route,
    'Connected route URL must change on upgrade'
  )
  return { previous, candidate }
}

// vx-bot/NOTE: Two server writes alone can be a transparent socket retry.
// Require two browser fetches with the same body and a visible first failure.
export const observeReplay = (context, origin) => {
  const requests = []
  const observe = request => {
    if (
      request.method() === 'POST' &&
      request.url() === origin + '/api/mutations'
    )
      requests.push(request)
  }
  context.on('request', observe)
  return async id => {
    context.off('request', observe)
    assert.equal(requests.length, 2, 'Expected a retry from the browser client')
    const [failed, replay] = requests
    for (const request of requests) {
      assert.equal(request.resourceType(), 'fetch')
      assert.equal(request.serviceWorker(), null)
      assert.equal(request.postDataJSON().operation_id, id)
    }
    assert.equal(
      failed.postData(),
      replay.postData(),
      'The queued operation changed on retry'
    )
    assert(failed.failure(), 'The client must observe a lost acknowledgement')
    assert.equal(replay.failure(), null)
    const response = await replay.response()
    assert.equal(response?.status(), 200)
    assert.equal(await response.finished(), null)
  }
}

// vx-bot/NOTE: Confirm the loaded module and the controlling worker both switched before cutting the network.
export const controlledBy = async (page, route) => {
  await expect
    .poll(
      () =>
        page.evaluate(async path => {
          const controller = navigator.serviceWorker.controller
          const build =
            controller &&
            new URL(controller.scriptURL).searchParams.get('build')
          const routeURL = new URL(path, location.href).href
          const registration = await navigator.serviceWorker.getRegistration()
          const active = (await caches.keys()).filter(key =>
            key.startsWith('vx-todos-shell-')
          )
          return {
            expectedController: build === routeURL,
            waiting: registration?.waiting?.state ?? null,
            expectedModule: performance.getEntriesByName(routeURL).length > 0,
            caches: active.length,
            expectedCache: active.includes('vx-todos-shell-' + routeURL)
          }
        }, route),
      { timeout: 16000, message: 'Waiting for offline shell ' + route }
    )
    .toEqual({
      expectedController: true,
      waiting: null,
      expectedModule: true,
      caches: 1,
      expectedCache: true
    })
}

const inspect = page =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('vx.todos.lab')
        open.onupgradeneeded = () => open.transaction.abort()
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('snapshots')
          const table = tx.objectStore('snapshots')
          const request = table.getAll()
          const keys = table.getAllKeys()
          const index =
            table.indexNames.contains('byScope') && table.index('byScope')
          const indexed = index && index.unique && index.getAllKeys()
          tx.oncomplete = () =>
            resolve({
              rows: request.result,
              version: db.version,
              keys: keys.result,
              indexedKeys: indexed ? indexed.result : null
            })
          tx.onabort = () => reject(tx.error)
          db.close()
        }
      })
  )

const snapshot = async (page, expectedVersion = 2) => {
  const { rows, version, indexedKeys, keys } = await inspect(page)
  assert.equal(version, expectedVersion, 'Unexpected Todos database version')
  assert.equal(rows.length, 1, 'Expected one disposable workspace')
  const { accountId, workspaceId } = rows[0].scope
  assert.deepEqual(keys, [JSON.stringify([accountId, workspaceId])])
  assert.deepEqual(
    indexedKeys,
    version === 2 ? keys : null,
    'Missing scope index or row'
  )
  return rows[0]
}

// vx-bot/NOTE: Prove that an unsafe upgrade cannot clear a pending edit or send it to the API.
const verifyRefusal = async ({ browser, origin, route, pending, reason }) => {
  const context = await browser.newContext()
  const requests = []
  context.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/'))
      requests.push(request.method())
  })
  try {
    const seed = await context.newPage()
    await seed.goto(origin)
    const version = reason === 'future' ? 3 : reason === 'missing index' ? 2 : 1
    const { accountId, workspaceId } = pending.scope
    const key = JSON.stringify([
      accountId,
      reason === 'wrong scope' ? workspaceId + '-other' : workspaceId
    ])
    const held = await seed.evaluateHandle(
      ({ version, key, pending }) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('vx.todos.lab', version)
          open.onupgradeneeded = () =>
            open.result.createObjectStore('snapshots').put(pending, key)
          open.onsuccess = () => resolve(open.result)
          open.onerror = () => reject(open.error)
        }),
      { version, key, pending }
    )
    if (reason !== 'blocked') await held.evaluate(db => db.close())
    // vx-bot/NOTE: The storage error view has no editor or offline-ready attribute.
    // Verify the candidate module, service worker and cache directly in this fresh profile.
    const page = await context.newPage()
    await page.goto(origin + '/connected', { waitUntil: 'domcontentloaded' })
    await controlledBy(page, route)
    await expect(page.locator('.connected__sync [role=status]')).toHaveText(
      reason === 'blocked'
        ? /Close older Todos tabs/
        : 'Local storage unavailable'
    )
    if (reason === 'blocked') await held.evaluate(db => db.close())
    else {
      await expect(page.getByRole('textbox', { name: 'New todo' })).toHaveCount(
        0
      )
      await expect(page.getByRole('button', { name: 'Add' })).toHaveCount(0)
    }
    const state = await inspect(page)
    assert.deepEqual(state, {
      rows: [pending],
      version,
      keys: [key],
      indexedKeys: null
    })
    assert.deepEqual(
      requests,
      [],
      'Unexpected API request while opening unsafe database'
    )
    console.log('PASS untouched local edit and no sync on ' + reason)
  } finally {
    await context.close()
  }
}

export const verifyRollback = async ({
  releases: { previous, candidate },
  context,
  activate,
  loseReply,
  lost,
  operations,
  pageFor,
  synced,
  button,
  checked,
  feed
}) => {
  const load = async build => {
    activate(build)
    const page = await pageFor(context)
    await controlledBy(page, build.route)
    await synced(page)
    return page
  }
  const old = await load(previous)
  await old.getByRole('textbox', { name: 'New todo' }).fill('Original')
  await button(old, 'Add').click()
  await expect.poll(async () => (await feed()).cursor).toBe(1)
  await synced(old)
  const seed = await snapshot(old, 1)
  assert.equal(seed.cursor, 1)
  assert.equal(seed.queue.length, 0)
  await old.getByRole('textbox', { name: 'New todo' }).fill('Keep this draft')
  console.log(
    'PASS previous browser client seeded the workspace',
    previous.normalized
  )

  const next = await load(candidate)
  await expect(checked(next, 'Original')).toBeVisible()
  assert.deepEqual(
    await snapshot(next),
    seed,
    'Upgrade changed the stored snapshot'
  )
  await expect(old.getByRole('alert')).toContainText('database change')
  await expect(old.getByText('Keep this draft', { exact: true })).toBeVisible()
  await expect(button(old, 'Add')).toHaveCount(0)
  await old.close()
  console.log(
    'PASS IndexedDB upgraded from 1 to 2 with an indexed scope and the old tab retained its draft'
  )
  await context.setOffline(true)
  await button(next, 'Edit Original').click()
  await next
    .getByRole('textbox', { name: 'Edit title' })
    .fill('Pending revision')
  await button(next, 'Save').click()
  await expect(checked(next, 'Pending revision')).toBeVisible()
  const pending = await snapshot(next)
  assert.equal(pending.queue.length, 1)
  const id = pending.queue[0].operation_id
  assert(id && id !== operations[0])
  await next.reload({ waitUntil: 'domcontentloaded' })
  await expect(checked(next, 'Pending revision')).toBeVisible()
  await controlledBy(next, candidate.route)
  assert.deepEqual(await snapshot(next), pending)
  assert.equal((await feed()).cursor, 1)
  const origin = new URL(next.url()).origin
  await next.close()
  console.log(
    'PASS candidate kept an unsent edit through offline reload',
    candidate.normalized
  )

  const verifyReplay = observeReplay(context, origin)
  loseReply()
  await context.setOffline(false)
  const restored = await load(previous)
  await expect(checked(restored, 'Pending revision')).toBeVisible()
  assert.equal(lost(), 1)
  await verifyReplay(id)
  const committed = await snapshot(restored)
  assert.equal(committed.cursor, 2)
  assert.deepEqual(committed.queue, [])
  assert.deepEqual(committed.scope, pending.scope)
  await restored.close()
  const reopened = await load(previous)
  await expect(checked(reopened, 'Pending revision')).toBeVisible()
  const saved = await snapshot(reopened)
  assert.deepEqual(saved, committed)
  assert.deepEqual(saved.queue, [])
  assert.deepEqual(saved.blocked, {})
  assert.deepEqual(operations.slice(1), [id, id])
  const remote = await feed()
  assert.equal(remote.cursor, 2)
  assert.equal(remote.items.at(-1).title, 'Pending revision')
  assert.equal(remote.items.at(-1).resource_id, pending.queue[0].resource_id)
  console.log(
    'PASS previous build retried the same operation after a lost receipt and committed the edit once'
  )
  assert.equal(new URL(reopened.url()).origin, origin)
  await reopened.close()
  activate(candidate)
  for (const reason of ['blocked', 'wrong scope', 'missing index', 'future']) {
    await verifyRefusal({
      browser: context.browser(),
      origin,
      route: candidate.route,
      pending,
      reason
    })
  }
  assert.deepEqual(operations.slice(1), [id, id])
  assert.deepEqual(await feed(), remote)
}
