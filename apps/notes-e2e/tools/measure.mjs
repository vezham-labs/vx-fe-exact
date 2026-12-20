import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'

import { webPayload } from '../../../vx/tools/release/web-payload.mjs'

const root = resolve(import.meta.dirname, '../../notes/.output/public')
const { files, normalized } = webPayload(root)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
}

const assets = new Map(
  files
    .filter(({ file }) => types[extname(file)])
    .map(({ file }) => [
      file === '_shell.html' ? '/' : '/' + file,
      { type: types[extname(file)], bytes: readFileSync(join(root, file)) }
    ])
)

// vx-bot/NOTE: Use one disposable loopback origin. Seed only its empty test page, before loading any app code.
const site = createServer((req, res) => {
  const path = req.url.split('?')[0]
  const item = assets.get(path)
  if (
    req.method !== 'GET' ||
    req.headers.host !== site.address().address + ':' + site.address().port ||
    (!item && path !== '/seed')
  ) {
    res.writeHead(404)
    return res.end()
  }
  res.writeHead(200, {
    'Content-Type': item?.type ?? types['.html'],
    'Cache-Control': 'no-store'
  })
  res.end(item?.bytes ?? '<!doctype html><title>Seed notes</title>')
})

const seed = count =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('app.vezham.notes', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('notebooks')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('notebooks', 'readwrite')
      tx.objectStore('notebooks').put(
        {
          revision: count,
          items: Array.from({ length: count }, (_, i) => ({
            id: i + 1,
            version: i + 1,
            title: 'Workshop ' + (i + 1),
            body: 'A synthetic meeting note for the release pilot. '.repeat(6),
            folder: 'Project ' + (i % 10),
            pinned: false,
            trashed: false
          }))
        },
        'personal'
      )
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })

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
const measure = async (browser, origin, count) => {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 850 },
    serviceWorkers: 'block'
  })
  try {
    const page = await context.newPage()
    await page.goto(origin + '/seed')
    await page.evaluate(seed, count)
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
    await page.keyboard.press('End')
    await page.keyboard.type(text, { delay: 55 })
    await page.waitForFunction(
      length => globalThis.measureNotes.inputs.length === length,
      text.length
    )
    assert((await body.inputValue()).includes(text), 'Editor lost input')
    const { inputs, heap } = await page.evaluate(() => ({
      inputs: globalThis.measureNotes.inputs,
      heap: globalThis.measureNotes.heap
    }))
    return {
      notes: count,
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
  for (const count of [100, 1000, 1000, 1000])
    console.log(JSON.stringify(await measure(browser, origin, count)))
} finally {
  await browser?.close()
  site.close()
  site.closeAllConnections()
}
