import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { workspaceFixture } from '../../../vx/tools/native/workspace-fixture.mjs'
import { checkAccounts } from './account-check.mjs'
import { accountFixture } from './account-fixture.mjs'
import { verifyAccountRollback } from './account-rollback.mjs'
import { observeReplay, rollbackBuilds, verifyRollback } from './rollback.mjs'
import {
  measureCatchUp,
  verifyBrowser,
  verifyWorkspaceRollback
} from './workspaces.mjs'

assert(
  process.env.TODO_API_BIN,
  'Set TODO_API_BIN to the compiled Go reference'
)
const binary = realpathSync(process.env.TODO_API_BIN)
const releases = process.argv.includes('--rollback') ? rollbackBuilds() : null
const load = root => ({
  root,
  assets: readdirSync(join(root, 'assets'))
    .filter(name => /^[\w.-]+\.(?:js|css|woff2|ttf)$/.test(name))
    .map(name => '/assets/' + name),
  shell: readFileSync(join(root, '_shell.html'))
})
let bundle = load(
  releases?.previous.root ??
    resolve(import.meta.dirname, '../../todos/.output/public')
)
const folder = mkdtempSync(join(tmpdir(), 'vx-todos-web-'))
const lab = process.argv.includes('--workspaces')
  ? workspaceFixture(folder)
  : undefined
const account =
  lab && process.argv.includes('--account') ? accountFixture(lab) : undefined
const truncate = process.argv.includes('--truncate-receipt')
const freshConnections = !lab && !truncate && !process.argv.includes('--serve')
if (truncate)
  assert(releases && !lab, 'Truncation is confined to the local rollback test')

const bind = async (server, port = 0) => {
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
const type = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2'
}
let oidc, paired
let processGo,
  browser,
  site,
  origin,
  api,
  drop = false,
  lost = 0
const operations = []
const serve = async (req, res) => {
  const url = new URL(req.url, origin)
  const path = url.pathname
  res.setHeader('Cache-Control', 'no-store')
  // vx-bot/NOTE: A dropped reply on a reused socket can be replayed below
  // fetch. Isolate the headerless failure. The truncated case keeps reuse.
  if (freshConnections) res.setHeader('Connection', 'close')
  if (req.headers.host !== new URL(origin).host || url.origin !== origin) {
    res.writeHead(403)
    return res.end()
  }
  if (req.method === 'GET') {
    const { root, assets, shell } = bundle
    if (path === '/connected' || path === '/connected/' || path === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.end(shell)
    }
    if (path === '/connected-assets.json') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify(assets))
    }
    if (path === '/todos-offline.js' || assets.includes(path)) {
      res.setHeader('Content-Type', type[extname(path)])
      return res.end(readFileSync(join(root, path)))
    }
  }
  if (oidc) return oidc.forward(req, res)
  if (account) return account.serve(req, res, api, origin, url)
  if (lab) return lab.serve(req, res, api, origin, url)
  const mutation = req.method === 'POST' && path === '/api/mutations'
  if (!mutation && !(req.method === 'GET' && path === '/api/changes')) {
    res.writeHead(404)
    return res.end()
  }
  let body
  if (mutation) {
    if (
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    ) {
      res.writeHead(403)
      return res.end()
    }
    const parts = []
    for await (const chunk of req) parts.push(chunk)
    body = Buffer.concat(parts).toString()
    operations.push(JSON.parse(body).operation_id)
  }
  const response = await fetch(api + path + url.search, {
    method: req.method,
    body,
    headers: { 'content-type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  })
  if (!response.ok) {
    res.writeHead(response.status, {
      'content-type': response.headers.get('content-type') ?? 'text/plain'
    })
    return res.end(await response.text())
  }
  if (drop && mutation) {
    drop = false
    lost++
    if (truncate) {
      const receipt = Buffer.from(await response.text())
      assert(receipt.length > 1)
      res.writeHead(response.status, {
        'content-type': 'application/json',
        'content-length': receipt.length
      })
      return res.write(receipt.subarray(0, 1), () => res.destroy())
    }
    await response.body?.cancel()
    return res.destroy()
  }
  const data = await response.text()
  res.writeHead(response.status, {
    'content-type': response.headers.get('content-type')
  })
  res.end(data)
}
const pageFor = async context => {
  const page = await context.newPage()
  page.setDefaultTimeout(16000)
  page.on('pageerror', error =>
    console.error('Browser error', error.message.slice(0, 160))
  )
  await page.goto(origin + '/connected', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.connected__sync [role=status]')).toHaveAttribute(
    'data-offline-ready',
    'true',
    { timeout: 25000 }
  )
  return page
}
const status = page => page.locator('.connected__sync [role=status]')
const synced = page =>
  expect(status(page)).toHaveText('Up to date', { timeout: 16000 })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const checked = (page, name) =>
  page.getByRole('checkbox', { name, exact: true })
const feed = async () => {
  const response = await fetch(api + '/api/changes?after=0', {
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  })
  if (!response.ok)
    throw new Error(
      'Checking the Todo feed failed with HTTP ' + response.status
    )
  return response.json()
}
const refresh = async page => {
  const response = page.waitForResponse(r =>
    r.url().startsWith(origin + '/api/changes')
  )
  await button(page, 'Sync now').click()
  await response
  await synced(page)
}
// vx-bot/NOTE: Keep the page open while a different build takes over.
// A ready registration can still belong to the wrong connected module.
const checkControllerChange = async page => {
  const current = await page.evaluate(
    () => navigator.serviceWorker.controller?.scriptURL
  )
  assert(current)
  const other = new URL(current)
  other.searchParams.set('build', origin + '/assets/connected-prior.js')
  const switchTo = async script => {
    await page.evaluate(async url => {
      await navigator.serviceWorker.register(url, { scope: '/connected' })
    }, script)
    await page.waitForFunction(url => {
      const controller = navigator.serviceWorker.controller
      return controller?.scriptURL === url && controller.state === 'activated'
    }, script)
  }
  await switchTo(other.href)
  await expect(status(page)).toHaveAttribute('data-offline-ready', 'false')
  await switchTo(current)
  await expect(status(page)).toHaveAttribute('data-offline-ready', 'true')
  console.log('PASS offline readiness followed the active connected worker')
}

const verifyConnectedClients = async () => {
  const mac = process.argv.includes('--mac')
    ? await import('./mac-cross.mjs')
    : null
  const app = mac?.buildMac({ api, folder })
  browser = await chromium.launch()
  const [first, second] = await Promise.all([
    browser.newContext({ viewport: { width: 360, height: 760 } }),
    browser.newContext()
  ])
  await first.addCookies([
    { url: origin, name: 'vx-account-test', value: 'present', httpOnly: true }
  ])
  const anonymous = []
  first.on('request', request => {
    if (request.url().startsWith(origin + '/api/')) anonymous.push(request)
  })
  const one = await pageFor(first)
  await synced(one)
  await first.setOffline(true)
  await one.getByRole('textbox', { name: 'New todo' }).fill('  Bring tea  ')
  await button(one, 'Add').click()
  await expect(checked(one, 'Bring tea')).toBeVisible()
  await one.reload({ waitUntil: 'domcontentloaded' })
  await expect(checked(one, 'Bring tea')).toBeVisible()
  assert.equal((await feed()).cursor, 0)
  console.log('PASS IndexedDB, offline creation and cold PWA reload')
  const verifyReplay = observeReplay(first, origin)
  drop = true
  await first.setOffline(false)
  await expect.poll(() => lost).toBe(1)
  await synced(one)
  assert.equal(operations.length, 2)
  assert.equal(operations[0], operations[1])
  await verifyReplay(operations[0])
  assert((await first.cookies(origin)).some(c => c.name === 'vx-account-test'))
  assert.deepEqual(
    new Set(anonymous.map(r => r.method())),
    new Set(['GET', 'POST'])
  )
  const cookies = await Promise.all(anonymous.map(r => r.headerValue('cookie')))
  assert(cookies.every(value => value === null))
  console.log('PASS anonymous Todo reads and writes omitted the browser cookie')
  assert.equal((await feed()).cursor, 1)
  console.log(
    'PASS lost HTTP acknowledgement, same operation ID and one insert'
  )
  const two = await pageFor(second)
  await expect(checked(two, 'Bring tea')).toBeVisible()
  await button(one, 'Edit Bring tea').click()
  await one.getByRole('textbox', { name: 'Edit title' }).fill('Keep this draft')
  await two.getByText('Bring tea', { exact: true }).click()
  await expect.poll(async () => (await feed()).cursor).toBe(2)
  await refresh(one)
  await expect(one.getByRole('textbox', { name: 'Edit title' })).toHaveValue(
    'Keep this draft'
  )
  await expect(button(one, 'Save a copy')).toBeVisible()
  await button(one, 'Cancel').click()
  await expect(checked(one, 'Bring tea')).toBeChecked()
  assert.equal((await feed()).cursor, 2)
  console.log('PASS independent browser completion and stale draft protection')
  await button(one, 'Delete Bring tea').click()
  await expect.poll(async () => (await feed()).cursor).toBe(3)
  await refresh(two)
  await expect(checked(two, 'Bring tea')).toHaveCount(0)
  await two.reload({ waitUntil: 'domcontentloaded' })
  await synced(two)
  await expect(checked(two, 'Bring tea')).toHaveCount(0)
  console.log('PASS deletion after reload in the second browser')

  await one.getByRole('textbox', { name: 'New todo' }).fill('Review plan')
  await button(one, 'Add').click()
  await expect.poll(async () => (await feed()).cursor).toBe(4)
  await refresh(two)
  await first.setOffline(true)
  await button(one, 'Edit Review plan').click()
  await one.getByRole('textbox', { name: 'Edit title' }).fill('Local revision')
  await button(one, 'Save').click()
  await expect(checked(one, 'Local revision')).toBeVisible()
  await button(two, 'Edit Review plan').click()
  await two.getByRole('textbox', { name: 'Edit title' }).fill('Shared revision')
  await button(two, 'Save').click()
  await expect.poll(async () => (await feed()).cursor).toBe(5)
  await first.setOffline(false)
  const review = one.getByRole('region', { name: 'Conflicting edit' })
  await expect(review).toContainText('Local revision')
  await expect(review).toContainText('Shared revision')
  await one.reload({ waitUntil: 'domcontentloaded' })
  await expect(review).toContainText('Local revision')
  await button(one, 'Discard local changes').click()
  await expect(checked(one, 'Shared revision')).toBeVisible()
  await synced(one)
  assert.equal((await feed()).cursor, 5)
  console.log(
    'PASS offline edit, conflict review after reload and explicit discard'
  )
  const sibling = await pageFor(first)
  await synced(sibling)
  await one.getByText('Shared revision', { exact: true }).click()
  await expect(checked(sibling, 'Shared revision')).toBeChecked()
  await expect.poll(async () => (await feed()).cursor).toBe(6)
  await expect(sibling.getByRole('listitem')).toHaveCount(1)
  const overflow = await sibling.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  )
  assert.equal(overflow, false)
  console.log('PASS same-origin tab refresh and narrow viewport')
  if (mac)
    await mac.crossClient({
      app,
      folder,
      one,
      synced,
      refresh,
      button,
      checked,
      feed,
      expect
    })

  await sibling.close()
  await refresh(two)
  const before = (await feed()).cursor
  await first.setOffline(true)
  await button(one, 'Delete Shared revision').click()
  await expect(checked(one, 'Shared revision')).toHaveCount(0)
  await button(two, 'Edit Shared revision').click()
  await two
    .getByRole('textbox', { name: 'Edit title' })
    .fill('Revised elsewhere')
  await button(two, 'Save').click()
  await expect.poll(async () => (await feed()).cursor).toBe(before + 1)
  await first.setOffline(false)
  await expect(review).toContainText('Delete Shared revision (completed)')
  await expect(review).toContainText('Revised elsewhere (completed)')
  await one.reload({ waitUntil: 'domcontentloaded' })
  await expect(review).toContainText('Delete Shared revision (completed)')
  await expect(one.getByText(/Your list is clear/)).toHaveCount(0)
  await button(one, 'Discard local changes').click()
  await expect(checked(one, 'Revised elsewhere')).toBeChecked()
  await expect(review).toHaveCount(0)
  await synced(one)
  assert.equal((await feed()).cursor, before + 1)
  console.log(
    'PASS offline deletion stayed reviewable after reload and kept the newer shared task'
  )
  await checkControllerChange(one)
}
const activate = release => {
  bundle = load(release.root)
}
const previousApi = () => {
  const path = process.env.TODO_PREVIOUS_API_BIN
  assert(
    path && isAbsolute(path),
    'Set TODO_PREVIOUS_API_BIN to a trusted absolute path'
  )
  const previous = realpathSync(path)
  const hash = file =>
    createHash('sha256').update(readFileSync(file)).digest('hex')
  const older = hash(previous),
    current = hash(binary)
  assert.notEqual(older, current, 'Use distinct Todo service executables')
  console.log('Go rollback binaries', older, current)
  return previous
}
const stopApi = async () => {
  if (
    processGo?.pid &&
    processGo.exitCode === null &&
    processGo.signalCode === null
  ) {
    const exit = once(processGo, 'exit')
    processGo.kill('SIGTERM')
    await exit
  }

  processGo = undefined
}
const startApi = async executable => {
  assert(!processGo)
  processGo = spawn(executable, [], {
    cwd: folder,
    env: {
      TODO_DB: join(folder, 'test.db'),
      TODO_PORT: new URL(api).port,
      ...(lab ? { TODO_ACCESS_FILE: lab.file } : {}),
      ...(oidc ? { TODO_OIDC_CONFIG: oidc.file } : {})
    },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  await once(processGo, 'spawn')
  for (let n = 0; n < 100; n++) {
    try {
      if (oidc) {
        assert.equal(processGo.exitCode, null)
        const reply = await fetch(api + '/auth/session', {
          signal: AbortSignal.timeout(2000),
          redirect: 'error'
        })
        assert.equal(reply.status, 403)
      } else if (lab) {
        assert.equal(processGo.exitCode, null)
        const response = await fetch(
          api + '/api/v1/workspaces/north/changes?after=0',
          { redirect: 'error', signal: AbortSignal.timeout(2000) }
        )
        assert.equal(response.status, 401)
      } else assert.equal((await feed()).cursor, 0)
      break
    } catch (error) {
      if (n === 99 || error.cause?.code !== 'ECONNREFUSED') throw error
      await delay(50)
    }
  }
}
const switchApi = async executable => {
  assert(
    processGo?.pid &&
      processGo.exitCode === null &&
      processGo.signalCode === null
  )
  const prior = processGo.pid
  await stopApi()
  await startApi(executable)
  assert.notEqual(processGo.pid, prior)
}
try {
  const temp = createServer()
  api = await bind(temp)
  await new Promise(resolve => temp.close(resolve))
  site = createServer((req, res) =>
    serve(req, res).catch(error => {
      console.error(error.message)
      res.destroy()
    })
  )
  if (process.argv.includes('--oidc')) {
    assert(!lab && !truncate)
    origin = (await bind(site)).replace('127.0.0.1', 'localhost')
    const { oidcFixture } = await import('./oidc-provider.mjs')
    const logout = process.argv.includes('--logout')
    assert(!logout || !releases)
    if (process.argv.includes('--native-accounts')) {
      assert(!logout && !releases)
      const { prepareNativeAccounts } = await import('./oidc-native.mjs')
      paired = await prepareNativeAccounts(folder, origin)
    }
    oidc = await oidcFixture({
      folder,
      bind,
      origin,
      api,
      logout,
      native: paired?.issuer
    })
  }
  const old = oidc && releases ? previousApi() : undefined
  await startApi(old ?? binary)
  const workspaceMac =
    lab && process.argv.includes('--workspace-mac')
      ? await import('./workspaces-mac.mjs')
      : undefined
  const mac = workspaceMac?.prepareWorkspaceMac(folder)
  if (!oidc) origin = await bind(site, mac?.port)
  if (oidc) {
    browser = await chromium.launch()
    const test = { browser, origin, provider: oidc, folder }
    if (paired) await paired.run({ ...test, restart: () => switchApi(binary) })
    else if (old) {
      const { verifyOidcRollback } = await import('./oidc-rollback.mjs')
      await verifyOidcRollback({
        ...test,
        releases,
        activate,
        upgrade: () => switchApi(binary),
        rollback: () => switchApi(old)
      })
    } else if (process.argv.includes('--logout')) {
      const { verifyProviderLogout } = await import('./oidc-logout.mjs')
      await verifyProviderLogout({ ...test, restart: () => switchApi(binary) })
    } else {
      const { checkOidc } = await import('./oidc-check.mjs')
      await checkOidc(test)
    }
  } else if (releases) {
    if (!lab)
      console.log(
        'Receipt failure:',
        truncate ? 'truncated body' : 'closed before headers'
      )
    browser = await chromium.launch()
    if (account)
      await verifyAccountRollback({
        browser,
        origin,
        lab,
        server: account,
        folder,
        releases,
        activate
      })
    else if (lab)
      await verifyWorkspaceRollback({
        browser,
        origin,
        lab,
        releases,
        activate
      })
    else
      await verifyRollback({
        releases,
        context: await browser.newContext(),
        activate,
        loseReply: () => {
          drop = true
        },
        lost: () => lost,
        operations,
        pageFor,
        synced,
        button,
        checked,
        feed
      })
  } else if (process.argv.includes('--serve')) {
    console.log(
      'Disposable Todos workspace',
      origin + '/connected' + (lab ? '#workspaces' : '')
    )
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM')])
  } else {
    if (lab) {
      browser = await chromium.launch()
      if (account) {
        await checkAccounts({
          browser,
          origin,
          lab,
          server: account,
          folder,
          bundle
        })
      } else if (process.argv.includes('--measure-catch-up')) {
        await measureCatchUp({ browser, origin, lab, mac })
      } else {
        const web = await verifyBrowser({ browser, origin, lab })
        if (mac) await workspaceMac.verifyWorkspaceMac(mac, lab, web)
      }
    } else await verifyConnectedClients()
  }
} finally {
  await browser?.close()
  oidc?.stop()
  if (site?.listening) {
    site.close()
    site.closeAllConnections()
  }
  await stopApi()
  rmSync(folder, { recursive: true, force: true })
}
