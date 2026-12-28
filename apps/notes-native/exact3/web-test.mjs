import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { loadSite, serveNotes, stored } from '../../notes-e2e/tools/site.mjs'

export const exactSite = dir => {
  const assets = new Map()
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!file.endsWith('.mjs') && file !== 'index.html') continue
    const script = file.endsWith('.mjs')
    assets.set(script ? '/' + file : '/', {
      type: script ? 'text/javascript' : 'text/html; charset=utf-8',
      bytes: readFileSync(join(dir, file))
    })
  }
  assert(assets.has('/'))
  return { assets }
}

const exercise = async (context, origin, choose, current, react) => {
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const id = name => page.getByTestId(name)
  const button = name => page.getByRole('button', { name, exact: true })
  const pick = async client => {
    await page.goto(origin + '/seed')
    choose(client)
    await page.goto(origin)
  }
  await page.goto(origin)
  await button('New note').click()
  await page
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Schedule')
  await page.getByRole('combobox', { name: 'Folder' }).fill('Travel')
  await page.getByRole('textbox', { name: 'Note body' }).fill('Original')
  await button('Save').click()
  await expect(button('Pin')).toBeVisible()
  const original = await page.evaluate(stored)
  assert.equal(original.revision, 1)
  await pick(current)
  await id('edit-1').click()
  await expect(id('body')).toHaveValue('Original')
  await expect(id('library')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 700 })
  await expect(id('library')).toHaveCount(0)
  const body =
    '**Ferry** [link](https://example.invalid/) ![picture](x) <img src=x>'
  await id('body').fill(body)
  await id('preview').click()
  await expect(page.locator('article strong')).toHaveText('Ferry')
  await expect(page.locator('article a, article img')).toHaveCount(0)
  await id('preview').click()
  await expect(id('body')).toHaveValue(body)
  await context.setOffline(true)
  await id('save').click()
  await expect(id('body-1')).toHaveText(body)
  await context.setOffline(false)
  const edited = {
    revision: 2,
    items: [{ ...original.items[0], version: 2, body }]
  }
  assert.deepEqual(await page.evaluate(stored), edited)
  console.log(
    'PASS React to Exact 3, compact editor, Markdown and offline save'
  )
  await pick(react)
  await page.getByRole('button', { name: /Schedule/ }).click()
  await expect(page.locator('article strong')).toHaveText('Ferry')
  await button('Pin').click()
  await expect(button('Unpin')).toBeVisible()
  await pick(current)
  await expect(id('pin-1')).toHaveText('Unpin')
  assert.deepEqual(await page.evaluate(stored), {
    revision: 3,
    items: [{ ...edited.items[0], version: 3, pinned: true }]
  })
  await id('pinned').click()
  await expect(id('title-1')).toHaveText('Schedule')
  await id('folder-Travel').click()
  await id('search').fill('absent')
  await expect(id('empty')).toHaveText('No matching notes.')
  await id('search').fill('ferry')
  await id('edit-1').click()
  await id('body').fill('Unsaved draft')
  console.log('PASS React rollback, re-upgrade, pin, folder and search')
  const other = await context.newPage()
  await other.goto(origin)
  await other.getByTestId('edit-1').click()
  await other.getByTestId('body').fill('Other tab')
  await other.getByTestId('save').click()
  await expect(other.getByTestId('body-1')).toHaveText('Other tab')
  await other.close()
  await id('save').click()
  await expect(id('status')).toContainText('Changed elsewhere')
  await expect(id('body')).toHaveValue('Unsaved draft')
  await id('copy').click()
  await expect(id('body-5')).toHaveText('Unsaved draft')
  await expect(id('body-1')).toHaveText('Other tab')
  await id('trash-1').click()
  await expect(id('count')).toHaveText('1 note')
  await id('trash').click()
  await id('restore-1').click()
  await expect(id('count')).toHaveText('0 notes')
  await page.reload()
  await expect(id('count')).toHaveText('2 notes')
  const saved = await page.evaluate(stored)
  assert.equal(saved.revision, 7)
  assert.deepEqual(
    saved.items.map(n => [n.id, n.body, n.trashed]),
    [
      [1, 'Other tab', false],
      [5, 'Unsaved draft', false]
    ]
  )
  console.log(
    'PASS competing drafts, save a copy, trash and restore after reload'
  )
  const sentinel = { schemaVersion: 2, revision: 7, items: saved.items }
  await page.evaluate(stored, sentinel)
  await page.reload()
  await expect(id('count')).toContainText('Cannot open local notes')
  await expect(id('new')).toBeDisabled()
  await expect(id('empty')).toHaveCount(0)
  assert.deepEqual(await page.evaluate(stored), sentinel)
  console.log('PASS future browser notebook refused and untouched')
}

export const webTest = async dir => {
  const react = loadSite()
  const { site, select } = serveNotes(react)
  const errors = []
  let browser
  try {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    browser = await chromium.launch({
      executablePath: process.env.CHROME || undefined
    })
    const context = await browser.newContext({ serviceWorkers: 'block' })
    context.on('weberror', e => errors.push(e.error().message))
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    await exercise(context, origin, select, exactSite(dir), react)
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    site.close()
  }
}
