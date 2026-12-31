import { chromium, expect } from '@playwright/test'
import axe from 'axe-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'

import { loadSite, serveNotes } from '../../../apps/notes-e2e/tools/site.mjs'
import { inspect } from './inspect-page.mjs'

const root = resolve(import.meta.dirname, '../../..')
const results = []
// vx-bot/NOTE: The hosted comparison requires exactly the two published pilots.
const includeCRM = process.argv[2] === '--include-crm'
assert.deepEqual(process.argv.slice(2), includeCRM ? ['--include-crm'] : [])
const products = ['todos', 'notes']
if (includeCRM) products.push('crm')

const exerciseCRM = async (page, check) => {
  const search = page.getByRole('searchbox')
  await expect(search).toBeEditable()
  await expect(page.getByRole('table')).toBeVisible()
  await check('directory')
  await search.fill('no matching name')
  const reset = page.getByRole('button', { name: 'Reset filters' })
  await expect(reset).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await check('empty search')
  await reset.click()
  const compact = page.viewportSize().width === 320
  const contact = page.getByRole('link', {
    name: compact ? 'Mira Rao Canopy' : 'Mira Rao',
    exact: true
  })
  await contact.press('Enter')
  const panel = page.getByRole('complementary', { name: 'Mira Rao' })
  await expect(
    panel.getByRole('heading', { level: compact ? 1 : 2, name: 'Mira Rao' })
  ).toBeVisible()
  await panel.getByRole('textbox').fill('Send quote')
  await check('detail')
  await panel.getByRole('button', { name: 'Save offline' }).click()
  await panel.getByRole('button', { name: 'Test conflict' }).click()
  await expect(panel.getByRole('button', { name: 'Use remote' })).toBeVisible()
  await check('conflict')
  await page.getByRole('button', { name: 'ES', exact: true }).click()
  await expect(panel.getByRole('heading', { name: 'Conflicto' })).toBeVisible()
  await check('Spanish conflict')
}

const exercise = async (page, product, check) => {
  if (product === 'crm') return exerciseCRM(page, check)
  const field = name => page.getByRole('textbox', { name, exact: true })
  if (product === 'todos') {
    const task = field('New todo')
    const item = page.getByRole('checkbox', { name: 'Review draft' })
    await expect(task).toBeEnabled()
    await check('empty')
    await task.fill('Review draft')
    await task.press('Enter')
    await expect(item).not.toBeChecked()
    await check('open')
    await item.press('Space')
    await expect(item).toBeChecked()
    await check('complete')
  } else {
    const create = page.getByRole('button', { name: 'New note' })
    await expect(create).toBeEnabled()
    await check('empty')
    await create.click()
    await field('Title').fill('Meeting notes')
    await field('Note body').fill('Collect feedback')
    await check('edit')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('article')).toContainText('Collect feedback')
    await check('read')
  }
}

const review = async (browser, origin, product, digest, width, colorScheme) => {
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    colorScheme,
    serviceWorkers: 'block',
    reducedMotion: 'reduce'
  })
  try {
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    const check = async name => {
      if (product === 'crm' && name !== 'offline page') {
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
        const clipped = await page
          .locator('.crm, .crm-table')
          .evaluateAll(nodes =>
            nodes
              .filter(node => node.scrollWidth > node.clientWidth)
              .map(node => node.className)
          )
        assert.deepEqual(clipped, [], 'Horizontal overflow in CRM ' + name)
      }
      results.push({
        product,
        digest,
        width,
        colorScheme,
        ...(await inspect(page, name))
      })
    }
    const openPage = async path => {
      const response = await page.goto(origin + path)
      assert.equal(response.status(), 200)
      await page.addScriptTag({ content: axe.source })
    }
    await openPage('/')
    await exercise(page, product, check)
    await openPage('/offline.html')
    await expect(page.getByRole('heading', { name: /offline/i })).toBeVisible()
    await check('offline page')
  } finally {
    await context.close()
  }
}

const browser = await chromium.launch()
try {
  for (const product of products) {
    const build = loadSite(resolve(root, 'apps', product, '.output/public'))
    const { site } = serveNotes(build)
    try {
      site.listen(0, '127.0.0.1')
      await once(site, 'listening')
      const origin = 'http://127.0.0.1:' + site.address().port
      for (const width of [1366, 320])
        for (const scheme of ['light', 'dark'])
          await review(
            browser,
            origin,
            product,
            build.normalized,
            width,
            scheme
          )
    } finally {
      site.close()
      site.closeAllConnections()
    }
  }
  const failures = results.filter(r => r.overflow > 0 || r.violations.length)
  console.log(
    JSON.stringify({ chromium: browser.version(), axe: axe.version, results })
  )
  assert.equal(results.length, includeCRM ? 56 : 32)
  assert.equal(failures.length, 0, JSON.stringify(failures, null, 2))
} finally {
  await browser.close()
}
