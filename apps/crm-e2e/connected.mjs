import { chromium, expect } from '@playwright/test'
import axe from 'axe-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'

import { inspect } from '../../vx/tools/release/inspect-page.mjs'
import { freePort, startAPI } from '../crm-native/lab/go.mjs'
import { oidcFixture } from '../todos-e2e/tools/oidc-provider.mjs'
import { crmClient } from './native-session.mjs'

const rollback = process.argv[2] === '--service-rollback'
assert.deepEqual(process.argv.slice(2), rollback ? ['--service-rollback'] : [])
const folder = mkdtempSync(join(tmpdir(), 'vx-crm-oidc-'))
const root = resolve(import.meta.dirname, '../crm/.output/public')
const bind = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
}
let fixture, stop, browser, origin
const web = createServer((req, res) => {
  if (!origin || req.headers.host !== new URL(origin).host)
    return res.writeHead(403).end()
  if (/^\/(auth|api\/v1)\//.test(req.url)) return fixture.forward(req, res)
  const path = new URL(req.url, origin).pathname
  let file
  if (['/', '/connected', '/connected/'].includes(path)) file = '_shell.html'
  else if (
    /^\/(assets|icons)\/[a-zA-Z0-9_./-]+$/.test(path) &&
    !path.includes('..')
  )
    file = path.slice(1)
  const type = file && types[extname(file)]
  if (type && req.method === 'GET')
    try {
      const bytes = readFileSync(join(root, file))
      res
        .writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
        .end(bytes)
      return
    } catch {
      // vx-bot/NOTE: Missing static assets return 404 below.
    }
  res.writeHead(404).end()
})
const policy = (role = 'editor') => {
  fixture.policy()
  const data = JSON.parse(readFileSync(fixture.file, 'utf8'))
  for (const m of data.members)
    m.crm_workspaces =
      m.account === 'bob'
        ? { north: 'editor' }
        : { south: 'reader', ...(role ? { north: role } : {}) }
  writeFileSync(fixture.file + '.next', JSON.stringify(data), { mode: 0o600 })
  renameSync(fixture.file + '.next', fixture.file)
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const see = async (page, text) =>
  expect(page.getByText(text, { exact: true })).toBeVisible({ timeout: 10000 })
const absent = async locator => expect(locator).toHaveCount(0)
const click = async (page, name) => button(page, name).click({ timeout: 10000 })
const recoverOwner = async (page, lifetime) => {
  await click(page, 'Refresh')
  await see(page, 'Sign in')
  fixture.next('subject-01', lifetime)
  await click(page, 'Sign in')
  await see(page, 'Recovered a queued change.')
  await see(page, 'Private pending')
}
const checkClosed = async page => {
  await see(page, 'Session unavailable. Check your access and try again.')
  await absent(page.getByText('Private pending'))
  await absent(button(page, 'Sync'))
}
const review = async (page, state) => {
  assert.equal(new URL(page.url()).origin, origin)
  if (!(await page.evaluate(() => Boolean(window.axe))))
    await page.addScriptTag({ content: axe.source })
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  const result = await inspect(page, state)
  assert.equal(result.overflow, 0, state)
  assert.deepEqual(result.violations, [])
  console.log('Accessibility', JSON.stringify(result))
}
const login = async (id, width, revision = 0) => {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    colorScheme: width === 390 ? 'light' : 'dark',
    viewport: { width, height: 820 }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.route('**/*', r =>
    [origin, fixture.issuer].includes(new URL(r.request().url()).origin)
      ? r.continue()
      : r.abort()
  )
  fixture.next(id)
  await page.goto(origin + '/#/north/1')
  await page.getByRole('link', { name: 'Open shared note' }).click()
  await click(page, 'Sign in')
  await see(page, 'Revision ' + revision)
  return page
}
const save = async (page, note) => {
  await page.getByLabel('New note').fill(note)
  await click(page, 'Save offline')
  await see(page, 'Saved on this device.')
}
const editRequest = raw => {
  const edit = JSON.parse(raw)
  assert.deepEqual(Object.keys(edit).sort(), ['base', 'note', 'operation'])
  assert(Number.isSafeInteger(edit.base) && edit.base >= 0)
  assert.equal(typeof edit.note, 'string')
  assert.match(edit.operation, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  return edit
}
const exercise = async native => {
  // vx-bot/NOTE: The shared issuer can prepare only one subject at a time.
  const a = await login('subject-01', 390)
  await see(a, 'alice')
  assert.equal(fixture.check(), 1)
  await review(a, 'compact editor')
  const b = await login('subject-02', 1160)
  await see(b, 'bob')
  await review(b, 'wide editor')
  assert.equal(fixture.check(), 2)
  console.log('PASS two OIDC accounts and contact navigation')
  const isContactRead = request =>
    request.url() === origin + '/api/v1/workspaces/north/crm/contacts/1' &&
    request.method() === 'GET'
  await a.context().setOffline(true)
  const unreachable = a.waitForEvent('requestfailed', isContactRead)
  await a.evaluate(() => window.dispatchEvent(new Event('focus')))
  await unreachable
  await save(a, 'Send quote')
  await a.context().setOffline(false)
  await a.reload()
  await see(a, 'Recovered a queued change.')
  await see(a, 'Send quote')
  await review(a, 'recovered change')
  await save(b, 'Staff edit')
  await click(b, 'Sync')
  await see(b, 'Revision 1')
  await click(a, 'Sync')
  await see(a, 'Staff edit')
  await see(a, 'Send quote')
  assert(
    await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  )
  await review(a, 'compact conflict')
  await click(a, 'Keep mine')
  const sent = fixture.writes.length
  fixture.drop()
  await click(a, 'Sync')
  await see(a, 'No confirmation. Retry the queued change.')
  await click(a, 'Sync')
  await see(a, 'Revision 2')
  assert(fixture.lost)
  const writes = fixture.writes.slice(sent)
  assert.equal(writes.length, 2)
  assert.deepEqual(editRequest(writes[0]), editRequest(writes[1]))
  assert.equal(writes[0], writes[1])
  console.log(
    'PASS offline queue, restart, conflict, narrow viewport and lost response replay'
  )
  await save(b, 'Second edit')
  await click(b, 'Sync')
  await see(b, 'Send quote')
  await review(b, 'wide conflict')
  await click(b, 'Use remote')
  await see(b, 'Revision 2')
  await save(a, 'Private pending')
  const state = await a.context().storageState({ indexedDB: true })
  assert(!fixture.hasSecret(JSON.stringify(state.origins)))
  assert(JSON.stringify(state.origins).includes('Private pending'))
  policy('reader')
  await click(a, 'Refresh')
  await see(a, 'Read only')
  await absent(a.getByText('Private pending'))
  await absent(button(a, 'Sync'))
  await review(a, 'reader')
  policy('')
  // vx-bot/NOTE: The OS connectivity hint can be stale while the API is reachable.
  const denied = a.waitForResponse(response =>
    isContactRead(response.request())
  )
  await a.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', {
      value: false,
      configurable: true
    })
    try {
      window.dispatchEvent(new Event('focus'))
    } finally {
      delete navigator.onLine
    }
  })
  assert.equal((await denied).status(), 403)
  await see(a, 'Session unavailable. Check your access and try again.')
  await absent(a.getByText('Send quote'))
  await review(a, 'revoked')
  policy()
  await click(a, 'Refresh')
  await see(a, 'Private pending')
  const tab = await a.context().newPage()
  await tab.goto(origin + '/connected#/north/1')
  await see(tab, 'Private pending')
  // vx-bot/NOTE: Leave the second tab idle. Its own API checks cannot reach Go.
  await tab.route('**/api/**', r => r.abort())
  const signedOutAt = fixture.writes.length
  await click(a, 'Sign out')
  await see(a, 'Sign in')
  await review(a, 'signed out')
  await absent(tab.getByText('Private pending'))
  await absent(tab.getByText('Send quote'))
  await absent(button(tab, 'Sync'))
  await absent(tab.getByText('alice'))
  await see(tab, 'Your session changed in another tab. Refresh to continue.')
  assert.equal(fixture.writes.length, signedOutAt)
  await click(b, 'Refresh')
  await see(b, 'Revision 2')
  assert.equal(fixture.check(), 2)
  console.log(
    'PASS use remote, storage, read-only, revoke, restore and sign-out across tabs'
  )
  // vx-bot/NOTE: The same browser can sign in as a different editor before the owner returns.
  fixture.next('subject-02')
  await click(a, 'Sign in')
  await see(a, 'bob')
  await see(a, 'Revision 2')
  await absent(a.getByText('Private pending'))
  await absent(button(a, 'Sync'))
  await click(a, 'Sign out')
  await see(a, 'Sign in')
  fixture.next('subject-01')
  await click(a, 'Sign in')
  await see(a, 'alice')
  await see(a, 'Recovered a queued change.')
  await see(a, 'Private pending')
  assert.equal(fixture.writes.length, signedOutAt)
  // vx-bot/NOTE: Hold the old workspace's session response until the next
  // workspace has opened. The previous request must be cancelled on navigation.
  const sessionUrl = origin + '/auth/session'
  const delayed = fixture.holdNextSession()
  const nextRequest = a.waitForRequest(sessionUrl)
  await click(a, 'Refresh')
  const request = await nextRequest
  const response = await Promise.race([
    delayed,
    request.response().then(() => {
      throw new Error('Session ended before the proxy held its response')
    })
  ])
  const cancelled = a.waitForEvent('requestfailed', req => req === request)
  try {
    assert.equal(response.status, 200)
    await see(a, 'Checking access…')
    await absent(a.getByText('Private pending'))
    await a.goto(origin + '/connected#/south/1')
    await see(a, 'south · Contact #1')
    await see(a, 'Read only')
  } finally {
    response.release()
  }
  await cancelled
  await see(a, 'Revision 0')
  await absent(button(a, 'Sync'))
  await absent(a.getByLabel('New note'))
  console.log(
    'PASS a delayed north session cannot reopen a private draft in the south workspace'
  )
  await absent(a.getByText('Private pending'))
  await absent(a.getByText('Send quote'))
  await a.goto(origin + '/connected#/north/1')
  await see(a, 'Private pending')
  await a.context().clearCookies()
  await click(a, 'Sync')
  await see(a, 'Access or stored data changed. Refresh before continuing.')
  await absent(a.getByText('Private pending'))
  await tab.close()
  console.log(
    'PASS same-browser account and workspace isolation, owner recovery and cookie expiry'
  )
  await recoverOwner(a, 'short')
  await a.context().setOffline(true)
  await checkClosed(a)
  await a.context().setOffline(false)
  console.log('PASS the editor closes at the issuer deadline while offline')
  await native.exercise(fixture.issuer)
  await click(b, 'Refresh')
  await see(b, 'Revision 3')
  await see(b, 'Call on Friday')
  assert(
    !fixture.hasSecret(
      JSON.stringify(
        (await b.context().storageState({ indexedDB: true })).origins
      )
    )
  )
  console.log(
    'PASS local native PKCE, browser readback and independent native revocation'
  )

  await recoverOwner(a)
  const endSession = fixture.notification({ sid: fixture.session() })
  assert.equal(await endSession(), 200)
  await a.evaluate(() => window.dispatchEvent(new Event('focus')))
  await checkClosed(a)
  await click(b, 'Refresh')
  await see(b, 'Revision 3')
  await see(b, 'Call on Friday')
  await recoverOwner(a)
  assert.equal(await endSession(), 200)
  await click(a, 'Refresh')
  await see(a, 'Private pending')
  await click(a, 'Sign out')
  await see(a, 'Sign in')
  console.log(
    'PASS provider logout, other editor access and safe replay after reauthentication'
  )

  // vx-bot/NOTE: The original receipt identifies an accepted edit, even if a colleague has already replaced it.
  const colleague = await login('subject-01', 390, 3)
  const before = fixture.writes.length
  await save(b, '\u0085First follow-up\u0085')
  fixture.drop()
  await click(b, 'Sync')
  await see(b, 'No confirmation. Retry the queued change.')
  await click(colleague, 'Refresh')
  await see(colleague, 'Revision 4')
  await see(colleague, 'First follow-up')
  await save(colleague, 'Confirmed meeting')
  await click(colleague, 'Sync')
  await see(colleague, 'Revision 5')
  await b.reload()
  await see(b, 'Recovered a queued change.')
  await click(b, 'Sync')
  await see(b, 'Up to date')
  await see(b, 'Revision 5')
  await see(b, 'Confirmed meeting')
  await absent(b.getByText('First follow-up'))
  const decisions = fixture.writes.slice(before)
  assert.equal(decisions.length, 3)
  assert.equal(editRequest(decisions[0]).note, 'First follow-up')
  assert.equal(decisions[0], decisions[2])
  await b.reload()
  await see(b, 'Revision 5')
  await see(b, 'Confirmed meeting')
  console.log(
    'PASS a lost receipt preserves the newer edit across restart and replay'
  )
}
try {
  origin = (await bind(web)).replace('127.0.0.1', 'localhost')
  const port = await freePort()
  const native = crmClient(origin)
  fixture = await oidcFixture({
    logout: true,
    native: native.grant,
    folder,
    mutation: req =>
      req.method === 'POST' && req.url.endsWith('/crm/contacts/1'),
    bind,
    origin,
    api: 'http://127.0.0.1:' + port
  })
  browser = await chromium.launch()
  if (rollback) {
    const { verifyServiceRollback } = await import('./service-rollback.mjs')
    await verifyServiceRollback({
      folder,
      port,
      fixture,
      policy,
      login,
      save,
      click,
      see
    })
  } else {
    policy()
    stop = await startAPI(folder, port, fixture.file, true)
    await exercise(native)
  }
} finally {
  await browser?.close()
  await stop?.()
  await fixture?.stop()
  web.close()
  web.closeAllConnections()
  rmSync(folder, { recursive: true, force: true })
}
