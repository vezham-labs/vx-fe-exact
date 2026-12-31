import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'

import { loadSite, serveNotes } from '../../../apps/notes-e2e/tools/site.mjs'
import { webProducts } from './pilot-sample.mjs'
import { checkOffline } from './web-offline.mjs'

const root = resolve(import.meta.dirname, '../../..')
const products = {
  notes: 'Vezham Notes',
  todos: 'Vezham Todos',
  crm: 'Vezham CRM'
}

// vx-bot/NOTE: A valid manifest can still point to an error page. Decode
// every advertised image from the built product with external requests blocked.
const installImages = async () => {
  const read = async (path, mime) => {
    const url = new URL(path, location.origin)
    if (url.origin !== location.origin)
      throw Error('External install asset: ' + url.href)
    const res = await fetch(url, { redirect: 'error', cache: 'no-store' })
    if (!res.ok || res.headers.get('content-type')?.split(';')[0] !== mime)
      throw Error('Wrong response for ' + url.pathname)
    return res
  }
  const href = document.querySelector('link[rel="manifest"]')?.href
  if (!href) throw Error('Missing app manifest')
  const manifest = await (await read(href, 'application/manifest+json')).json()
  const icons = [
    ...manifest.icons,
    ...manifest.shortcuts.flatMap(item => item.icons)
  ]
  for (const link of document.querySelectorAll(
    'link[rel~="icon"],link[rel="mask-icon"],link[rel="apple-touch-icon"]'
  )) {
    const mask = link.rel === 'mask-icon'
    icons.push({
      src: link.href,
      sizes: link.rel === 'apple-touch-icon' ? '512x512' : '64x64',
      type: mask ? 'image/svg+xml' : 'image/png'
    })
  }
  const xml = await (await read('/browserconfig.xml', 'application/xml')).text()
  const tiles = new DOMParser()
    .parseFromString(xml, 'application/xml')
    .querySelectorAll('tile [src]')
  if (tiles.length !== 4) throw Error('Missing desktop install tiles')
  for (const node of tiles)
    icons.push({
      src: node.getAttribute('src'),
      sizes: node.tagName.match(/\d+x\d+/)?.[0],
      type: 'image/png'
    })
  const found = new Set()
  for (const { src, type, sizes } of icons) {
    const url = new URL(src, location.origin)
    const file = await (await read(src, type)).blob()
    const img = new Image()
    img.src = URL.createObjectURL(file)
    try {
      await img.decode()
      if (img.naturalWidth + 'x' + img.naturalHeight !== sizes)
        throw Error('Wrong dimensions for ' + url.pathname)
    } finally {
      URL.revokeObjectURL(img.src)
    }
    found.add(url.pathname)
  }
  return { manifest, files: [...found].sort() }
}

const review = async (browser, origin, product) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    await page.goto(origin)
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1)
    const { manifest, files } = await page.evaluate(installImages)
    assert.equal(manifest.name, products[product])
    assert.equal(manifest.id, 'vezham-' + product)
    assert.equal(manifest.display, 'standalone')
    for (const size of [192, 512])
      assert(
        manifest.icons.some(
          icon => icon.type === 'image/png' && icon.sizes === size + 'x' + size
        )
      )
    assert.equal(files.length, 15)
    const start = new URL(manifest.start_url, origin)
    assert.equal(start.origin, origin)
    assert.equal(start.pathname, '/')
    await page.goto(start.href)
    if (product === 'todos')
      await expect(
        page.getByRole('textbox', { name: 'New todo' })
      ).toBeEditable()
    else if (product === 'notes')
      await expect(page.getByRole('button', { name: 'New note' })).toBeEnabled()
    else {
      assert.equal(product, 'crm')
      await expect(page.getByRole('searchbox')).toBeEditable()
      await expect(page.getByRole('table')).toBeVisible()
    }
    const cdp = await context.newCDPSession(page)
    assert.deepEqual((await cdp.send('Page.getAppManifest')).errors, [])
    assert.deepEqual(
      (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors,
      []
    )
    console.log(
      'PASS',
      product,
      files.length,
      'local install images and standalone launch'
    )
    return start.href
  } finally {
    await context.close()
  }
}

const browser = await chromium.launch()
try {
  for (const product of webProducts) {
    const build = loadSite(resolve(root, 'apps', product, '.output/public'))
    // vx-bot/NOTE: Exercise direct static files as well as clean URL redirects.
    const { site } = serveNotes(build, { cleanUrls: product === 'notes' })
    try {
      site.listen(0, '127.0.0.1')
      await once(site, 'listening')
      const origin = 'http://127.0.0.1:' + site.address().port
      const start = await review(browser, origin, product)
      // vx-bot/NOTE: Only these clients ship a worker for the offline home page.
      if (product === 'todos' || product === 'notes')
        await checkOffline(browser, origin, product, build.assets, site, start)
    } finally {
      if (site.listening) site.close()
      site.closeAllConnections()
    }
  }
} finally {
  await browser.close()
}
