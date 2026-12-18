import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { isAbsolute } from 'node:path'

import { webPayload } from '../../../vx/tools/release/web-payload.mjs'

const release = name => {
  const root = process.env[name]
  assert(
    root && isAbsolute(root),
    'Set ' + name + ' to a trusted absolute public directory'
  )
  const { files, normalized } = webPayload(root)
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

// vx-bot/NOTE: Confirm the loaded module and the controlling worker both switched before cutting the network.
const controlledBy = async (page, route) => {
  await expect
    .poll(
      () =>
        page.evaluate(async path => {
          const controller = navigator.serviceWorker.controller
          if (!controller) return false
          const build = new URL(controller.scriptURL).searchParams.get('build')
          const routeURL = new URL(path, location.href).href
          if (
            build !== routeURL ||
            !performance.getEntriesByName(routeURL).length
          )
            return false
          const active = (await caches.keys()).filter(key =>
            key.startsWith('vx-todos-shell-')
          )
          return active.length === 1 && active[0] === 'vx-todos-shell-' + build
        }, route),
      { timeout: 16000, message: 'Waiting for offline shell ' + route }
    )
    .toBe(true)
}

const snapshot = async page => {
  const rows = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('vx.todos.lab')
        open.onupgradeneeded = () => open.transaction.abort()
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('snapshots')
          const request = tx.objectStore('snapshots').getAll()
          tx.oncomplete = () => resolve(request.result)
          tx.onabort = () => reject(tx.error)
          db.close()
        }
      })
  )
  assert.equal(rows.length, 1, 'Expected one disposable workspace')
  return rows[0]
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
  const seed = await snapshot(old)
  assert.equal(seed.cursor, 1)
  assert.equal(seed.queue.length, 0)
  await old.close()
  console.log(
    'PASS previous browser client seeded the workspace',
    previous.normalized
  )

  const next = await load(candidate)
  await expect(checked(next, 'Original')).toBeVisible()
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
  await next.close()
  console.log(
    'PASS candidate kept an unsent edit through offline reload',
    candidate.normalized
  )

  loseReply()
  await context.setOffline(false)
  const restored = await load(previous)
  await expect(checked(restored, 'Pending revision')).toBeVisible()
  assert.equal(lost(), 1)
  await restored.close()
  const reopened = await load(previous)
  await expect(checked(reopened, 'Pending revision')).toBeVisible()
  const saved = await snapshot(reopened)
  assert.equal(saved.cursor, 2)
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
}
