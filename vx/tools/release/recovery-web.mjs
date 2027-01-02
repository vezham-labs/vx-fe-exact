import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, renameSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { serveNotes, stored } from '../../../apps/notes-e2e/tools/site.mjs'
import { exactSite } from '../../../apps/notes-native/exact3/web-test.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import { exportWeb } from '../../../apps/todos-native/exact3/connected/web-copy.mjs'
import { hash, manifest } from '../native-kit/exact3-payload.mjs'
import { cli, env, invoke } from '../native-kit/exact3.mjs'
import { recoveryBinaries } from './recovery-binaries.mjs'
import { stageRecovery } from './recovery-inputs.mjs'

// vx-bot/NOTE: The pinned CLI builds only within the disposable staging directory.
// The output inventory is read afterwards and never supplies a command or arguments.
const buildSite = dir => {
  const { result } = invoke(dir, 'check', 'check', 'web', '--strict')
  assert(result.ok && !result.errors && !result.holes.length)
  execFileSync(cli, ['--static-web', 'build', '.', '--out', 'site'], {
    cwd: dir,
    env,
    stdio: 'inherit'
  })
  return join(dir, 'site')
}

// vx-bot/NOTE: Only the two SQLite products need a Go broker or a notebook fixture. The offline CRM uses its own settings rehearsal.
const buildPair = (root, product) => {
  const build = version => {
    const dir = join(root, product + '-' + version)
    stageRecovery(dir, product, 'web', version, env)
    const site = buildSite(dir)
    const digest = hash(JSON.stringify(manifest(site)))
    console.log('Site', product, version, digest)
    return { site, digest }
  }
  const current = build('current'),
    previous = build('previous')
  assert.notEqual(current.digest, previous.digest)
  return { current: current.site, previous: previous.site }
}

const switcher = async (browser, origin, path, serve, ready, exercise) => {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 }
  })
  try {
    const errors = []
    context.on('weberror', error => errors.push(error.error().message))
    await context.route('**/*', r =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort()
    )
    let page
    const id = name => page.getByTestId(name)
    const open = async site => {
      await page?.close()
      serve(site)
      page = await context.newPage()
      await page.goto(origin + path)
      await expect(id(ready)).toBeVisible()
      return page
    }
    await exercise(open, id)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}
const todos = async (browser, root, { current, previous }) => {
  const link = join(root, 'active')
  const serve = site => {
    symlinkSync(site, link + '.next', 'dir')
    renameSync(link + '.next', link)
  }
  process.env.TODO_API_BIN = recoveryBinaries()('candidate')
  const lab = await startLab(root, link, link)
  try {
    await switcher(
      browser,
      lab.origin,
      '/reference',
      serve,
      'new-todo',
      async (open, id) => {
        const count = (pending, revision) =>
          expect(id('count')).toHaveText(
            '1 left · ' + pending + ' queued · revision ' + revision
          )
        const first = await open(current)
        await id('new-todo').fill('Unsent pending edit')
        await id('add').click()
        await count(1, 0)
        const queued = await exportWeb(first, false)
        lab.network.drop = true
        await id('sync').click()
        await expect(id('message')).toContainText('Sync unavailable')
        assert.equal(lab.network.lost, 1)
        assert.equal((await lab.feed()).cursor, 1)
        const restored = await open(previous)
        await count(1, 0)
        assert.deepEqual(await exportWeb(restored, false), queued)
        await id('sync').click()
        await count(0, 1)
        const settled = await exportWeb(restored, false)
        const returned = await open(current)
        await count(0, 1)
        assert.deepEqual(await exportWeb(returned, false), settled)
        await id('sync').click()
        await expect(id('sync')).toBeEnabled()
        await count(0, 1)
        assert.equal(lab.network.operations.length, 2)
        assert.deepEqual(lab.network.operations[0], lab.network.operations[1])
        assert.equal((await lab.feed()).cursor, 1)
      }
    )
    console.log(
      'PASS Todos rollback and return after a lost response, two identical attempts and one change'
    )
  } finally {
    await lab.stop()
  }
}

const notes = async (browser, { current, previous }) => {
  const { site, select } = serveNotes(exactSite(current))
  site.listen(0, '127.0.0.1')
  try {
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    await switcher(
      browser,
      origin,
      '/',
      dir => select(exactSite(dir)),
      'new',
      async (open, id) => {
        const first = await open(current)
        await id('new').click()
        await id('title').fill('A saved draft')
        await id('body').fill('முதல் • v1')
        await id('save').click()
        await expect(id('body-1')).toHaveText('முதல் • v1')
        const before = await first.evaluate(stored)
        await id('edit-1').click()
        await id('body').fill('not committed')
        const restored = await open(previous)
        await expect(id('body-1')).toHaveText('முதல் • v1')
        assert.deepEqual(await restored.evaluate(stored), before)
        await id('edit-1').click()
        await id('body').fill('Second edit from older client')
        await id('save').click()
        await expect(id('body-1')).toHaveText('Second edit from older client')
        const second = await restored.evaluate(stored)
        const returned = await open(current)
        await expect(id('body-1')).toHaveText('Second edit from older client')
        assert.deepEqual(await returned.evaluate(stored), second)
        const sentinel = { ...second, schemaVersion: 2 }
        await returned.evaluate(stored, sentinel)
        await returned.reload()
        await expect(id('new')).toBeDisabled()
        await expect(id('count')).toContainText('Cannot open local notes')
        assert.deepEqual(await returned.evaluate(stored), sentinel)
      }
    )
    console.log(
      'PASS Notes saved edits in both directions, unsaved edits excluded, future schema untouched'
    )
  } finally {
    site.close()
  }
}

const root = mkdtempSync(join(tmpdir(), 'vx-web-recovery-'))
try {
  const tasks = buildPair(root, 'todos'),
    book = buildPair(root, 'notes')
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    await todos(browser, root, tasks)
    await notes(browser, book)
  } finally {
    await browser.close()
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
