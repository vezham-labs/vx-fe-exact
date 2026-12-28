import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import { validate } from './migrate.mjs'

// vx-bot/NOTE: Mutate a closed snapshot after conversion. The second task must not reuse the first task's receipt.
export const duplicateOperation = entry => {
  const value = validate(entry)
  assert.equal(value.queue.length, 1)
  const [first] = value.queue
  value.queue.push({
    ...first,
    resource_id: randomUUID(),
    title: 'Another draft'
  })
  const body = JSON.stringify(value)
  assert.throws(() => validate({ ...entry, body }), /Repeated operation/)
  return body
}

// vx-bot/NOTE: Seed raw IndexedDB so a successful import cannot mask a runtime regression.
const rawSnapshot = async ({ key, value, write, legacy }) => {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open(
      legacy ? 'vx.todos.lab' : 'vx.todos.exact3',
      legacy || 1
    )
    req.onupgradeneeded = () => {
      const table = req.result.createObjectStore('snapshots')
      if (legacy === 2)
        table.createIndex('byScope', ['scope.accountId', 'scope.workspaceId'], {
          unique: true
        })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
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

export const checkDamagedBrowser = async (browser, lab, entry) => {
  const duplicate = duplicateOperation(entry)
  const check = async (value, legacy = 0, draft = '') => {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const calls = []
    try {
      const page = await context.newPage()
      if (draft) {
        await page.goto(lab.origin + '/connected')
        await expect(page.locator('.connected__sync [role=status]')).toHaveText(
          'Up to date',
          { timeout: 20000 }
        )
        await page.getByRole('textbox', { name: 'New todo' }).fill(draft)
      } else await page.goto(lab.origin + '/empty')
      page.on('request', req => {
        if (new URL(req.url()).pathname.startsWith('/api/'))
          calls.push(req.method())
      })
      const args = { key: entry.id, legacy }
      assert.deepEqual(
        await page.evaluate(rawSnapshot, { ...args, value, write: true }),
        [value]
      )
      if (draft) {
        await page.getByRole('button', { name: 'Sync now' }).click()
        await expect(page.getByText(draft, { exact: true })).toBeVisible()
        await expect(page.getByText(/Copy any draft below/)).toBeVisible()
      } else
        await page.goto(lab.origin + (legacy ? '/connected' : '/reference'))
      await expect(
        page.getByText('Local storage unavailable', { exact: false })
      ).toBeVisible({ timeout: 20000 })
      await expect(page.getByRole('button', { name: /^Sync/ })).toHaveCount(0)
      await expect(page.getByRole('textbox', { name: 'New todo' })).toHaveCount(
        0
      )
      await expect(page.getByText('Web draft', { exact: true })).toHaveCount(0)
      assert.deepEqual(await page.evaluate(rawSnapshot, args), [value])
      assert.deepEqual(calls, [])
    } finally {
      await context.close()
    }
  }
  await check('')
  await check(null)
  await check(duplicate)
  await check(JSON.parse(duplicate), 1)
  await check(JSON.parse(duplicate), 2)
  await check(null, 2)
  await check(undefined, 2)
  await check(JSON.parse(duplicate), 2, 'Unsaved text to copy')
  console.log(
    'PASS invalid IndexedDB snapshots stay unchanged without API calls in Exact, React and React upgrade'
  )
}
