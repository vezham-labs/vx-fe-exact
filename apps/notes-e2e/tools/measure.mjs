import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { once } from 'node:events'

import { inputDelay } from '../../../vx/tools/native-kit/browser-measure.mjs'
import { seedBook, workshop } from './fixture.mjs'
import { loadRestore, loadSite, serveNotes, stored } from './site.mjs'

const current = loadSite()
const { normalized } = current
const compare = process.argv.includes('--compare')
const restore = compare ? loadRestore(current) : undefined
const { site, select } = serveNotes(current)

const instrument = () => {
  const heap = []
  const inputs = []
  const sample = () => {
    if (performance.memory) heap.push(performance.memory.usedJSHeapSize)
  }
  const nextPaint = done =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        sample()
        done(performance.now())
      })
    )
  new MutationObserver((_, watch) => {
    if (!document.querySelector('.vn-entry strong')) return
    watch.disconnect()
    nextPaint(time => {
      performance.mark('notes-ready', { startTime: time })
    })
  }).observe(document, { subtree: true, childList: true })
  document.addEventListener(
    'input',
    event => {
      if (event.target.tagName === 'TEXTAREA')
        nextPaint(time => inputs.push(time - event.timeStamp))
    },
    true
  )
  globalThis.measureNotes = { inputs, heap, sample }
}

const scroll = async element => {
  const distance = element.scrollHeight - element.clientHeight
  const times = []
  for (let frame = 0; frame <= 60; frame++) {
    times.push(await new Promise(requestAnimationFrame))
    element.scrollTop = (distance * frame) / 60
    if (frame % 10 === 0) globalThis.measureNotes.sample()
  }
  return {
    ready: performance.getEntriesByName('notes-ready')[0].startTime,
    reachedEnd: distance > 0 && Math.abs(distance - element.scrollTop) < 2,
    intervals: times.slice(1).map((time, index) => time - times[index])
  }
}

const p95 = values =>
  Math.round(
    [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]
  )
// vx-bot/NOTE: Keep the old timing windows intact. Exercise search and
// persistence after capturing editor and heap samples for both clients.
const searchAndSave = async (page, book, text) => {
  const current = book.items.at(-1)
  const updated = {
    ...current,
    body: current.body + text,
    version: book.revision + 1
  }
  const expected = {
    revision: updated.version,
    items: [updated, ...book.items.slice(0, -1)]
  }
  const titles = page.locator('.vn-entry strong')
  const search = page.getByRole('searchbox', { name: 'Search notes' })
  const context = page.context()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(search).toBeEnabled()
  await expect(page.locator('article')).toContainText(text.trim())
  assert.deepEqual(await page.evaluate(stored), expected)
  // vx-bot/NOTE: Every prefix matches all rows. A selective search also has to show the right note.
  const searchP95Ms = await inputDelay(search, '', 'synthetic meeting no')
  const order = [...book.items].reverse().map(note => note.title)
  assert.deepEqual(await titles.allTextContents(), order)
  await search.fill(text.trim().toUpperCase())
  await expect(titles).toHaveText([current.title])
  await search.fill('Workshop 1')
  await expect(titles).toHaveText(
    order.filter(title => title.startsWith('Workshop 1'))
  )
  await search.fill('no such workshop')
  await expect(page.getByText('No matching notes.')).toBeVisible()
  await context.setOffline(false)
  await page.reload()
  await expect(page.locator('article')).toContainText(text.trim())
  assert.deepEqual(await titles.allTextContents(), order)
  assert.deepEqual(await page.evaluate(stored), expected)
  return searchP95Ms
}

const measure = async (browser, origin, count) => {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 850 },
    serviceWorkers: 'block'
  })
  try {
    const page = await context.newPage()
    await page.goto(origin + '/seed')
    const book = workshop(count)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.evaluate(seedBook, book)
    await page.addInitScript(instrument)
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(
      () => performance.getEntriesByName('notes-ready').length
    )
    assert.equal(
      await page.locator('.vn-entry').count(),
      count,
      'Expected the full seeded notebook'
    )
    const list = await page.locator('.vn-entries').evaluate(scroll)
    assert(list.reachedEnd, 'Could not scroll through the notebook')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    const body = page.getByRole('textbox', { name: 'Note body' })
    await body.focus()
    const text = ' measure editor input time '
    // vx-bot/NOTE: End alone stops at a visual line break in a wrapped textarea.
    await body.evaluate(field =>
      field.setSelectionRange(field.value.length, field.value.length)
    )
    await page.keyboard.type(text, { delay: 55 })
    await page.waitForFunction(
      length => globalThis.measureNotes.inputs.length === length,
      text.length
    )
    assert.equal(await body.inputValue(), book.items.at(-1).body + text)
    const { inputs, heap } = await page.evaluate(() => ({
      inputs: globalThis.measureNotes.inputs,
      heap: globalThis.measureNotes.heap
    }))
    const searchP95Ms = await searchAndSave(page, book, text)
    assert.deepEqual(errors, [])
    return {
      notes: count,
      searchP95Ms,
      reopenedRevision: book.revision + 1,
      listReadyMs: Math.round(list.ready),
      scrollFrameP95Ms: p95(list.intervals),
      inputP95Ms: p95(inputs),
      maxSampledJsHeapMiB: heap.length
        ? Math.round(Math.max(...heap) / 1024 / 1024)
        : null
    }
  } finally {
    await context.close()
  }
}

let browser
try {
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  const origin = 'http://127.0.0.1:' + site.address().port
  browser = await chromium.launch({ args: ['--enable-precise-memory-info'] })
  console.log(
    'Notes',
    normalized,
    'Chromium',
    browser.version(),
    process.platform,
    process.arch
  )
  if (restore) {
    console.log('Restore', restore.normalized)
    const clients = { restore, current }
    for (const client of Object.values(clients)) {
      select(client)
      await measure(browser, origin, 100)
    }
    // vx-bot/NOTE: Balance run order and warm both clients before collecting samples.
    const order = ['restore', 'current', 'current', 'restore']
    for (const name of [...order, ...order]) {
      select(clients[name])
      const sample = await measure(browser, origin, 1000)
      console.log(JSON.stringify({ name, ...sample }))
    }
  } else {
    for (const count of [100, 1000, 1000, 1000])
      console.log(JSON.stringify(await measure(browser, origin, count)))
  }
} finally {
  await browser?.close()
  site.close()
  site.closeAllConnections()
}
