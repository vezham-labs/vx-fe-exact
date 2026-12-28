import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { join } from 'node:path'

import { migrate, validate, writeDatabase } from './migrate.mjs'
import { exportWeb, importWeb } from './web-copy.mjs'

const timeout = 20000
const open = async (browser, lab, entries, legacy = false) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(timeout)
  page.on('pageerror', error =>
    console.error('Browser error', error.message.slice(0, 160))
  )
  if (entries) {
    await page.goto(lab.origin + '/empty')
    await importWeb(page, entries, legacy)
    await assert.rejects(importWeb(page, entries, legacy), /not empty/)
  }
  await page.goto(lab.origin + (legacy ? '/connected' : '/reference'))
  return page
}
const task = (page, name) => page.getByRole('checkbox', { name, exact: true })
const status = page => page.locator('.connected__sync [role=status]')
const get = async (page, legacy = false) => {
  const entries = await exportWeb(page, legacy)
  assert.equal(entries.length, 1)
  return validate(entries[0])
}
const counts = (page, left, queued, cursor) =>
  expect(page.getByTestId('count')).toHaveText(
    left + ' left · ' + queued + ' queued · revision ' + cursor,
    { timeout }
  )

// vx-bot/NOTE: Write an invalid value directly so the importer's validation cannot mask a provider regression.
const rawSnapshot = async ({ key, value, write }) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('vx.todos.exact3', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('snapshots')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('snapshots', write ? 'readwrite' : 'readonly')
      const store = tx.objectStore('snapshots')
      if (write) store.put(value, key)
      const rows = store.getAll(key)
      tx.oncomplete = () => resolve(rows.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
const checkDamaged = async (browser, lab, key, value) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const page = await context.newPage()
    await page.goto(lab.origin + '/empty')
    assert.deepEqual(
      await page.evaluate(rawSnapshot, { key, value, write: true }),
      [value]
    )
    await page.goto(lab.origin + '/reference')
    await expect(page.getByTestId('error')).toBeVisible({ timeout })
    await expect(page.getByTestId('sync')).toHaveCount(0)
    await expect(page.getByTestId('new-todo')).toHaveCount(0)
    assert.deepEqual(await page.evaluate(rawSnapshot, { key }), [value])
  } finally {
    await context.close()
  }
}
export const webTest = async (folder, lab) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  const { network, feed } = lab
  const file = name => join(folder, name + '.sqlite')
  try {
    const prior = await open(browser, lab, null, true)
    await expect(status(prior)).toHaveText('Up to date', { timeout })
    await prior.context().setOffline(true)
    await prior.getByRole('textbox', { name: 'New todo' }).fill('  Web draft  ')
    await prior.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(task(prior, 'Web draft')).toBeVisible({ timeout })
    const previous = await exportWeb(prior, true)
    const before = validate(previous[0])
    assert.equal(before.queue.length, 1)
    await prior.context().close()
    writeDatabase(file('legacy'), previous, 1)
    const current = migrate(file('legacy'), file('candidate'), 'upgrade')
    await checkDamaged(browser, lab, current.entries[0].id, '')
    await checkDamaged(browser, lab, current.entries[0].id, null)
    console.log(
      'PASS invalid IndexedDB snapshots stay unchanged and cannot sync'
    )
    const page = await open(browser, lab, current.entries)
    await counts(page, 1, 1, 0)
    assert.deepEqual(await get(page), before)
    console.log(
      'PASS React offline queue → SQLite → Exact 3 IndexedDB with matching payload'
    )
    network.drop = true
    const sync = async p => p.getByTestId('sync').click()
    await sync(page)
    await expect(page.getByTestId('message')).toContainText(
      'Sync unavailable',
      { timeout }
    )
    assert.equal(network.lost, 1)
    assert.equal((await feed()).cursor, 1)
    await page.reload()
    await counts(page, 1, 1, 0)
    await sync(page)
    await counts(page, 1, 0, 1)
    assert.deepEqual(network.operations, [before.queue[0], before.queue[0]])
    assert.equal((await feed()).cursor, 1)
    console.log(
      'PASS dropped web acknowledgement replayed one identical operation after reload'
    )

    const other = await open(browser, lab)
    await sync(other)
    await counts(other, 1, 0, 1)
    const id = before.queue[0].resource_id
    await page.getByTestId('remove-' + id).click()
    await counts(page, 0, 1, 1)
    await other.getByTestId('toggle-' + id).click()
    await counts(other, 0, 1, 1)
    await sync(other)
    await counts(other, 0, 0, 2)
    await other.context().close()
    await sync(page)
    await counts(page, 0, 1, 2)
    await expect(page.getByTestId('discard-' + id)).toBeVisible({ timeout })
    await page.getByTestId('new-todo').fill('After upgrade')
    await page.getByTestId('add').click()
    await counts(page, 1, 2, 2)
    await page.reload()
    await counts(page, 1, 2, 2)
    const pending = await get(page)
    assert.equal(pending.blocked[id], 409)
    const queued = pending.queue[1]
    writeDatabase(file('edited'), await exportWeb(page))
    const restore = migrate(file('edited'), file('restored'), 'rollback')
    await page.context().close()
    network.offline = true
    const restored = await open(browser, lab, restore.entries, true)
    await expect(
      restored.getByRole('region', { name: 'Conflicting edit' })
    ).toBeVisible({ timeout })
    await expect(task(restored, 'After upgrade')).toBeVisible({ timeout })
    assert.deepEqual(await get(restored, true), pending)
    console.log(
      'PASS SQLite rollback restored conflict, pending creation and cursor in React'
    )
    network.offline = false
    await restored.reload()
    await expect.poll(async () => (await feed()).cursor, { timeout }).toBe(3)
    await expect
      .poll(async () => (await get(restored, true)).queue.length, { timeout })
      .toBe(1)
    assert.deepEqual(network.operations.at(-1), queued)
    const back = await exportWeb(restored, true)
    await restored.context().close()
    writeDatabase(file('downgraded'), back, 1)
    const again = migrate(file('downgraded'), file('again'), 'upgrade')
    const last = await open(browser, lab, again.entries)
    await counts(last, 1, 1, 3)
    await last.getByTestId('discard-' + id).click()
    await counts(last, 1, 0, 3)
    await last.getByTestId('remove-' + id).click()
    await counts(last, 1, 1, 3)
    await sync(last)
    await counts(last, 1, 0, 4)
    await last.reload()
    await counts(last, 1, 0, 4)
    assert.equal((await get(last)).rows[id].row.deleted, true)
    assert.equal((await feed()).cursor, 4)
    console.log(
      'PASS restored React sync, second upgrade, conflict resolution and remote tombstone'
    )
  } finally {
    await browser.close()
  }
}
