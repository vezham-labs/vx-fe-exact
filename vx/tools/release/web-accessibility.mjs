import { chromium, expect } from '@playwright/test'
import axe from 'axe-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'

import { loadSite, serveNotes } from '../../../apps/notes-e2e/tools/site.mjs'

const root = resolve(import.meta.dirname, '../../..')
const results = []

const inspect = async (page, state) => {
  const viewport = page.locator('meta[name="viewport"]')
  await expect(viewport).toHaveCount(1)
  const content = await viewport.getAttribute('content')
  assert.match(content, /width\s*=\s*device-width/i)
  assert.doesNotMatch(content, /maximum-scale|user-scalable\s*=\s*(?:0|no)/i)
  await expect(page.getByRole('main')).toHaveCount(1)
  const scan = await page.evaluate(async () => {
    await document.fonts.ready
    const { violations, incomplete, passes } = await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: [
          'wcag2a',
          'wcag2aa',
          'wcag21a',
          'wcag21aa',
          'wcag22aa',
          'best-practice'
        ]
      }
    })
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      passed: passes.length,
      incomplete: incomplete.map(rule => rule.id),
      violations: violations.flatMap(rule =>
        rule.nodes.map(node => ({
          id: rule.id,
          target: node.target,
          reason: node.failureSummary
        }))
      )
    }
  })
  assert(scan.passed > 0, 'No automated checks ran')
  return { state, ...scan }
}

const exercise = async (page, product, check) => {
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
  for (const product of ['todos', 'notes']) {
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
  assert.equal(results.length, 32)
  assert.equal(failures.length, 0, JSON.stringify(failures, null, 2))
} finally {
  await browser.close()
}
