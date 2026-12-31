import { chromium, expect } from '@playwright/test'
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

import { freePort, startAPI } from '../crm-native/lab/go.mjs'
import { oidcFixture } from '../todos-e2e/tools/oidc-provider.mjs'
import { crmClient } from './native-session.mjs'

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
const login = async (id, width, revision = 0) => {
  const context = await browser.newContext({
    serviceWorkers: 'block',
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
try {
  origin = (await bind(web)).replace('127.0.0.1', 'localhost')
  const port = await freePort()
  const native = crmClient(origin)
  fixture = await oidcFixture({
    native: native.grant,
    folder,
    mutation: req =>
      req.method === 'POST' && req.url.endsWith('/crm/contacts/1'),
    bind,
    origin,
    api: 'http://127.0.0.1:' + port
  })
  policy()
  stop = await startAPI(folder, port, fixture.file, true)
  browser = await chromium.launch()
  const a = await login('subject-01', 390)
  const b = await login('subject-02', 1160)
  assert.equal(fixture.check(), 2)
  console.log('PASS two OIDC accounts and contact navigation')
  await a.context().setOffline(true)
  await save(a, 'Send quote')
  await a.context().setOffline(false)
  await a.reload()
  await see(a, 'Recovered a queued change.')
  await see(a, 'Send quote')
  await save(b, 'Staff edit')
  await click(b, 'Sync')
  await see(b, 'Revision 1')
  await click(a, 'Sync')
  await see(a, 'Staff edit')
  await see(a, 'Send quote')
  assert(
    await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  )
  await click(a, 'Keep mine')
  const sent = fixture.writes.length
  fixture.drop()
  await click(a, 'Sync')
  await see(a, 'No confirmation. Retry the queued change.')
  await click(a, 'Sync')
  await see(a, 'Revision 2')
  assert(fixture.lost)
  const writes = fixture.writes
    .slice(sent)
    .map(raw => JSON.parse(raw).operation)
  assert.equal(writes.length, 2)
  assert(writes[0] && writes[0] === writes[1])
  console.log(
    'PASS offline queue, restart, conflict, narrow viewport and lost response replay'
  )
  await save(b, 'Second edit')
  await click(b, 'Sync')
  await see(b, 'Send quote')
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
  policy('')
  await a.evaluate(() => window.dispatchEvent(new Event('focus')))
  await see(a, 'Session unavailable. Check your access and try again.')
  await absent(a.getByText('Send quote'))
  policy()
  await click(a, 'Refresh')
  await see(a, 'Private pending')
  const tab = await a.context().newPage()
  await tab.goto(origin + '/connected#/north/1')
  await see(tab, 'Private pending')
  await click(a, 'Sign out')
  await see(a, 'Sign in')
  await click(tab, 'Sync')
  await see(tab, 'Access or stored data changed. Refresh before continuing.')
  await absent(tab.getByText('Private pending'))
  await click(b, 'Refresh')
  await see(b, 'Revision 2')
  assert.equal(fixture.check(), 2)
  console.log(
    'PASS use remote, storage, read-only, revoke, restore and sign-out across tabs'
  )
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
  assert.equal(JSON.parse(decisions[0]).note, 'First follow-up')
  assert.equal(decisions[0], decisions[2])
  await b.reload()
  await see(b, 'Revision 5')
  await see(b, 'Confirmed meeting')
  console.log(
    'PASS a lost receipt preserves the newer edit across restart and replay'
  )
} finally {
  await browser?.close()
  await stop?.()
  await fixture?.stop()
  web.close()
  web.closeAllConnections()
  rmSync(folder, { recursive: true, force: true })
}
