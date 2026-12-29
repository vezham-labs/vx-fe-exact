import { expect } from '@playwright/test'
import assert from 'node:assert/strict'

const icon = '/icons/icon-192x192.png'
const script = '/home-offline.js'
const probe = '/api/private-probe'
const keep = 'unrelated-application'
const cacheNames = page =>
  page.evaluate(async () => (await caches.keys()).sort())
const contents = (page, name) =>
  page.evaluate(async id => {
    const cache = await caches.open(id)
    return (await cache.keys()).map(req => req.method + ' ' + req.url).sort()
  }, name)

// vx-bot/NOTE: Serve a candidate with one damaged asset under a new
// revision. Registration must reject it and keep the current worker.
const update = async () => {
  const registration = await navigator.serviceWorker.ready
  const current = registration.active
  const result = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error('Worker update timed out')),
      12000
    )
    registration.addEventListener(
      'updatefound',
      () => {
        const next = registration.installing
        const observe = () => {
          if (['installed', 'redundant'].includes(next.state)) {
            clearTimeout(timer)
            resolve(next.state)
          }
        }
        next.addEventListener('statechange', observe)
        observe()
      },
      { once: true }
    )
  })
  await registration.update()
  return [await result, registration.active === current]
}

const verifyUpdate = async (page, assets, name) => {
  const worker = assets.get(script)
  const original = assets.get(icon)
  const shell = assets.get('/_shell.html')
  const candidate = name.slice(0, -64) + '0'.repeat(64)
  const code = worker.bytes.toString().replace(name, candidate)
  assert.notEqual(code, worker.bytes.toString())
  assets.set(script, { ...worker, bytes: Buffer.from(code) })
  try {
    assets.set(icon, {
      ...original,
      bytes: Buffer.concat([original.bytes, Buffer.of(0)])
    })
    assert.deepEqual(await page.evaluate(update), ['redundant', true])
    assert.deepEqual(await cacheNames(page), [keep, name].sort())
    assets.set(icon, original)
    const stale = shell.bytes
      .toString()
      .replace('/assets/', '/assets/unavailable-')
    assert.notEqual(stale, shell.bytes.toString())
    assets.set('/_shell.html', { ...shell, bytes: Buffer.from(stale) })
    assert.deepEqual(await page.evaluate(update), ['redundant', true])
    assert.deepEqual(await cacheNames(page), [keep, name].sort())
    assets.set('/_shell.html', shell)
    assert.deepEqual(await page.evaluate(update), ['installed', true])
    assert.deepEqual(await cacheNames(page), [keep, name, candidate].sort())
    return candidate
  } finally {
    assets.set(icon, original)
    assets.set('/_shell.html', shell)
    assets.set(script, worker)
  }
}

const restricted = async path =>
  Promise.all(
    [
      fetch(path),
      fetch('/manifest.webmanifest', {
        headers: { Authorization: 'Bearer test-placeholder' }
      }),
      fetch('/icons/icon-192x192.png?private=1'),
      fetch('/connected')
    ].map(request =>
      request.then(
        res => res.ok,
        () => false
      )
    )
  )

const exercise = async (page, product) => {
  const field = name => page.getByRole('textbox', { name, exact: true })
  const sample = 'Private offline draft'
  if (product === 'notes') {
    await page.getByRole('button', { name: 'New note' }).click()
    await field('Title').fill(sample)
    await field('Note body').fill('Saved on this device')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('heading', { name: sample })).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('button', { name: new RegExp(sample) })
    ).toBeVisible()
  } else {
    await field('New todo').fill(sample)
    await field('New todo').press('Enter')
    const row = page.getByRole('checkbox', { name: sample })
    await expect(page.getByRole('status')).toHaveText('1 item left')
    await row.press('Space')
    await expect(row).toBeChecked()
    await expect(page.getByRole('status')).toHaveText('0 items left')
    await page.reload()
    await expect(field('New todo')).toBeEditable()
    await expect(page.getByRole('checkbox')).toHaveCount(0)
  }
}

export const checkOffline = async (
  browser,
  origin,
  product,
  assets,
  site,
  start
) => {
  const context = await browser.newContext()
  try {
    const paths = [...assets.keys()].filter(path =>
      /^\/assets\/[\w.-]+\.(?:js|css|woff2|ttf)$|^\/icons\/icon-(?:square-)?\d+x\d+\.png$/.test(
        path
      )
    )
    paths.push(
      '/_shell.html',
      '/manifest.webmanifest',
      '/favicon-light.png',
      '/favicon-dark.png',
      '/safari-pinned-tab.svg',
      '/browserconfig.xml'
    )
    const expected = paths.map(path => 'GET ' + origin + path).sort()
    assets.set('/_shell.html', assets.get('/'))
    assets.set(probe, {
      type: 'application/json',
      bytes: Buffer.from('{"private":true}')
    })
    assets.set('/connected', assets.get('/'))
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    await page.goto(origin + '/seed')
    await page.evaluate(id => caches.open(id).then(() => true), keep)
    await page.goto(start)
    await page.waitForFunction(
      () => navigator.serviceWorker.controller?.state === 'activated',
      null,
      { timeout: 12000 }
    )
    const [name] = (await cacheNames(page)).filter(id => id !== keep)
    assert.match(name, new RegExp('^vx-home-' + product + '-[a-f0-9]{64}$'))
    assert.deepEqual(await page.evaluate(restricted, probe), [
      true,
      true,
      true,
      true
    ])
    assert.deepEqual(await contents(page, name), expected)
    const candidate = await verifyUpdate(page, assets, name)
    await page.close()
    await context.setOffline(true)
    site.closeAllConnections()
    await new Promise(done => site.close(done))
    const offline = await context.newPage()
    const response = await offline.goto(start, {
      waitUntil: 'domcontentloaded',
      timeout: 10000
    })
    assert(response.fromServiceWorker())
    await expect
      .poll(() => cacheNames(offline))
      .toEqual([keep, candidate].sort())
    assert.deepEqual(await offline.evaluate(restricted, probe), [
      false,
      false,
      false,
      false
    ])
    await exercise(offline, product)
    const manifest = JSON.parse(assets.get('/manifest.webmanifest').bytes)
    for (const path of ['/', ...manifest.shortcuts.map(item => item.url)]) {
      assert((await offline.goto(origin + path)).fromServiceWorker())
      const control =
        product === 'notes'
          ? offline.getByRole('button', { name: 'New note' })
          : offline.getByRole('textbox', { name: 'New todo' })
      await expect(control).toBeEnabled()
    }
    const excluded = await context.newPage()
    for (const path of ['/?private=1', '/connected']) {
      await assert.rejects(
        excluded.goto(origin + path, { timeout: 5000 }),
        /ERR_(INTERNET_DISCONNECTED|FAILED|CONNECTION_REFUSED)/
      )
    }
    await excluded.close()
    assert.deepEqual(await contents(offline, candidate), expected)
    console.log(
      'PASS',
      product,
      paths.length,
      'public files, rejected damaged asset and stale shell, activated replacement, offline restart, edits and shortcuts'
    )
  } finally {
    await context.close()
  }
}
