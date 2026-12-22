import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { isAbsolute } from 'node:path'
import { test } from 'node:test'

import { loadSite, serveNotes } from './site.mjs'

const previous = process.env.NOTES_RESTORE_WEB
assert(
  previous && isAbsolute(previous),
  'Set NOTES_RESTORE_WEB to the previous trusted public directory'
)
const restore = loadSite(previous)
const current = loadSite()
assert.notEqual(
  restore.normalized,
  current.normalized,
  'Supply different Notes clients'
)
const stored = replacement =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => request.transaction.abort()
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(
        'notebooks',
        replacement ? 'readwrite' : 'readonly'
      )
      const store = tx.objectStore('notebooks')
      if (replacement) store.put(replacement, 'personal')
      const note = store.get('personal')
      tx.oncomplete = () => {
        db.close()
        resolve(note.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })

test('recover edited notes across a browser rollback without losing newer data', async () => {
  const { site, select } = serveNotes(restore)
  let browser
  try {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    browser = await chromium.launch()
    const context = await browser.newContext({ serviceWorkers: 'block' })
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    const button = name => page.getByRole('button', { name, exact: true })
    const body = page.getByRole('textbox', { name: 'Note body' })
    const choose = async payload => {
      await page.goto(origin + '/seed')
      select(payload)
      await page.goto(origin)
      await page.getByRole('button', { name: /Schedule/ }).click()
    }
    console.log(
      'Restore',
      restore.normalized,
      'candidate',
      current.normalized,
      'Chromium',
      browser.version()
    )
    await page.goto(origin)
    await button('New note').click()
    await page
      .getByRole('textbox', { name: 'Title', exact: true })
      .fill('Schedule')
    await page.getByRole('combobox', { name: 'Folder' }).fill('Travel')
    await body.fill('Original')
    await button('Save').click()
    await expect(button('Pin')).toBeVisible()
    const original = await page.evaluate(stored)
    assert.equal(original.items.length, 1)
    assert.equal(original.revision, 1)
    console.log('PASS previous browser client created the notebook')
    await choose(current)
    await button('Edit').click()
    await expect(body).toHaveValue('Original')
    const text = 'Saved while offline'
    await body.fill(text)
    await context.setOffline(true)
    await button('Save').click()
    await expect(page.locator('article')).toContainText(text)
    await context.setOffline(false)
    const edited = await page.evaluate(stored)
    assert.deepEqual(edited, {
      revision: 2,
      items: [{ ...original.items[0], body: text, version: 2 }]
    })
    console.log('PASS current browser client saved an offline edit')
    await choose(restore)
    await expect(page.locator('article')).toContainText(text)
    await button('Pin').click()
    await expect(button('Unpin')).toBeVisible()
    const pinned = await page.evaluate(stored)
    assert.deepEqual(pinned, {
      revision: 3,
      items: [{ ...edited.items[0], version: 3, pinned: true }]
    })
    console.log('PASS previous client read the edit and saved a pin')
    await choose(current)
    await expect(button('Unpin')).toBeVisible()
    assert.deepEqual(await page.evaluate(stored), pinned)
    console.log(
      'PASS current client reopened the same note without an extra write'
    )
    await page.goto(origin + '/seed')
    const future = { ...pinned, schemaVersion: 2, extra: 'preserve this data' }
    await page.evaluate(stored, future)
    await page.goto(origin)
    await expect(page.getByRole('alert')).toContainText(
      'Local notes unavailable'
    )
    await expect(button('New note')).toHaveCount(0)
    assert.deepEqual(await page.evaluate(stored), future)
    console.log('PASS future notebook remained untouched')
  } finally {
    await browser?.close()
    site.close()
    site.closeAllConnections()
  }
})
