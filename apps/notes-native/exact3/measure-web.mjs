import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { release } from 'node:os'

import {
  browserMemory,
  inputDelay,
  scrollFrames
} from '../../../vx/tools/native-kit/browser-measure.mjs'
import { hash, manifest } from '../../../vx/tools/native-kit/exact3-payload.mjs'
import { seedBook } from '../../notes-e2e/tools/fixture.mjs'
import { serveNotes, stored } from '../../notes-e2e/tools/site.mjs'
import { keys, sampleSeries } from './measure.mjs'
import { exactSite } from './web-test.mjs'

const observeReady = count => {
  const watch = new MutationObserver(() => {
    const button = document.querySelector('[data-testid="edit-' + count + '"]')
    if (
      !button ||
      button.disabled ||
      !document.querySelector('[data-testid="ready"]')
    )
      return
    watch.disconnect()
    requestAnimationFrame(() =>
      requestAnimationFrame(() => performance.mark('notes-ready'))
    )
  })
  watch.observe(document, { childList: true, subtree: true, attributes: true })
}

const measure = async (
  browser,
  cdp,
  origin,
  count,
  { initial, selected, edited, expected }
) => {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 850 },
    serviceWorkers: 'block'
  })
  try {
    const errors = []
    context.on('weberror', e => errors.push(e.error().message))
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const id = name => page.getByTestId(name)
    await page.goto(origin + '/seed')
    await page.evaluate(seedBook, initial)
    await page.addInitScript(observeReady, count)
    await page.goto(origin)
    await page.waitForFunction(
      () => performance.getEntriesByName('notes-ready').length > 0
    )
    const readyMs = await page.evaluate(
      () => performance.getEntriesByName('notes-ready')[0].startTime
    )
    await expect(id('count')).toHaveText(count + ' notes')
    await expect(id('title-' + count)).toHaveText(selected.title)
    const memory = [await browserMemory(cdp)]
    const mounted = () => page.locator('[data-testid^="entry-"]').count()
    const mountedFirst = await mounted()
    const list = id('note-list')
    const scrollFrameP95Ms = await scrollFrames(list, false)
    await expect(id('edit-1')).toBeInViewport()
    await expect(id('title-1')).toHaveText(initial.items[0].title)
    const mountedLast = await mounted()
    assert(mountedFirst < count && mountedLast < count)
    memory.push(await browserMemory(cdp))
    await list.evaluate(el => {
      el.scrollTop = 0
    })
    await id('edit-' + count).click()
    const input = id('body')
    await expect(input).toHaveValue(selected.body)
    await input.focus()
    await input.evaluate(field =>
      field.setSelectionRange(field.value.length, field.value.length)
    )
    const inputTwoFramesP95Ms = await inputDelay(input, selected.body, keys)
    memory.push(await browserMemory(cdp))
    await context.setOffline(true)
    try {
      await id('save').click()
      await expect(id('status')).toHaveText('Saved')
      assert.deepEqual(await page.evaluate(stored), expected)
    } finally {
      await context.setOffline(false)
    }
    await page.reload()
    await id('edit-' + count).click()
    await expect(id('body')).toHaveValue(edited.body)
    assert.deepEqual(await page.evaluate(stored), expected)
    memory.push(await browserMemory(cdp))
    assert.deepEqual(errors, [])
    return {
      readyMs,
      scrollFrameP95Ms,
      inputTwoFramesP95Ms,
      mountedFirst,
      mountedLast,
      sampledRssBytes: Math.max(...memory)
    }
  } finally {
    await context.close()
  }
}
export const measureWeb = async (dir, root, exact) => {
  const git = (cwd, ...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  const inputs = () => ({
    system: process.platform,
    os: release(),
    arch: process.arch,
    commit: git(root, 'rev-parse', 'HEAD'),
    exact: git(exact, 'rev-parse', 'HEAD'),
    dirty: Boolean(
      git(root, 'status', '--porcelain') || git(exact, 'status', '--porcelain')
    ),
    payload: hash(JSON.stringify(manifest(dir)))
  })
  const before = inputs()
  const { site } = serveNotes(exactSite(dir))
  let browser
  try {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    browser = await chromium.launch({
      executablePath: process.env.CHROME || undefined
    })
    const cdp = await browser.newBrowserCDPSession()
    const series = await sampleSeries((count, data) =>
      measure(browser, cdp, origin, count, data)
    )
    assert.deepEqual(inputs(), before, 'Build changed while measuring')
    return {
      product: 'notes',
      platform: 'web',
      browser: browser.version(),
      node: process.version,
      ...before,
      ...series
    }
  } finally {
    await browser?.close()
    site.close()
  }
}
