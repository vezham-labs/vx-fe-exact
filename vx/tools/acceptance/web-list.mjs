import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { workspaceRows } from '../../../apps/todos-e2e/tools/workspaces.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import {
  browserMemory,
  inputDelay,
  scrollFrames
} from '../native-kit/browser-measure.mjs'
import { digest } from '../native-kit/exact3-payload.mjs'
import { webIdentity, webPayload } from '../native-kit/web-payload.mjs'
import {
  taskCount as count,
  summarizeList
} from '../release/web-list-metrics.mjs'

const root = resolve(import.meta.dirname, '../../..')
const tasks = join(root, 'apps/todos')
const site = join(tasks, '.output/public')
const fingerprint = () => {
  const { normalized, raw } = webPayload(
    site,
    webIdentity(join(tasks, 'vx.app.yaml'))
  )
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  return {
    normalized,
    raw,
    commit: git('rev-parse', 'HEAD'),
    clean: !git('status', '--porcelain'),
    go: digest(process.env.TODO_API_BIN)
  }
}
const title = 'Offline receipt'
const seed = async lab => {
  const { ticket } = lab.accounts.issue('alice', 'north')
  const edits = []
  for (let i = 1; i < count; i++) {
    const row = {
      resource_id: randomUUID(),
      operation_id: randomUUID(),
      title: 'Shared ' + i,
      base_version: 0,
      version: 1,
      done: false,
      deleted: false,
      client_created_at: new Date().toISOString()
    }
    const res = await fetch(lab.origin + '/api/v1/workspaces/north/mutations', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-vx-lab': 'todos',
        authorization: 'Bearer ' + ticket
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify(row)
    })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).resource_id, row.resource_id)
    edits.push(row)
  }
  return edits
}
const read = async page => {
  const rows = await workspaceRows(page)
  assert.equal(rows.length, 1)
  const [result] = rows
  assert.deepEqual(result.scope, { accountId: 'alice', workspaceId: 'north' })
  assert.deepEqual(result.blocked, {})
  return result
}
// vx-bot/NOTE: Remote rows have no local operation identifier. Match each one
// against Go's log and receipt, then also check the browser's own operation ID.
const checkRows = (folder, edits, state) => {
  const db = new DatabaseSync(
    join(folder, 'go.sqlite.workspaces/north.sqlite'),
    { readOnly: true }
  )
  try {
    const log = db
      .prepare('SELECT cursor,body FROM changes ORDER BY cursor')
      .all()
    const table = new Map(
      db
        .prepare('SELECT id,body FROM todos')
        .all()
        .map(r => [r.id, JSON.parse(r.body)])
    )
    const ops = new Map(
      db
        .prepare('SELECT id,body FROM operations')
        .all()
        .map(r => [r.id, JSON.parse(r.body)])
    )
    for (const size of [
      log.length,
      table.size,
      ops.size,
      edits.length,
      state.cursor,
      Object.keys(state.rows).length
    ])
      assert.equal(size, count)
    assert.deepEqual(state.queue, [])
    for (const [
      i,
      { operation_id, base_version, ...fields }
    ] of edits.entries()) {
      const id = fields.resource_id
      const row = JSON.parse(log[i].body)
      const { server_created_at, ...rest } = row
      assert.equal(log[i].cursor, i + 1)
      assert.equal(base_version, 0)
      assert(Number.isFinite(Date.parse(server_created_at)))
      assert.deepEqual(rest, fields)
      assert.deepEqual(ops.get('alice:' + operation_id), row)
      assert.deepEqual(table.get(id), row)
      assert.deepEqual(state.rows[id].row, row)
    }
    const last = edits.at(-1)
    assert.equal(state.rows[last.resource_id].operationId, last.operation_id)
  } finally {
    db.close()
  }
}
const trial = async (lab, folder, edits, browser) => {
  const ctx = await browser.newContext({
    viewport: { width: 1366, height: 850 },
    serviceWorkers: 'block'
  })
  const errors = []
  ctx.on('weberror', e => errors.push(e.error().message))
  await ctx.route('**/*', r =>
    new URL(r.request().url()).origin === lab.origin ? r.continue() : r.abort()
  )
  const page = await ctx.newPage()
  page.setDefaultTimeout(45000)
  const sample = await browser.newBrowserCDPSession()
  const rss = []
  const measure = async () => rss.push(await browserMemory(sample))
  const status = page.locator('.connected__sync [role=status]')
  const input = page.locator('.todos__form input')
  const titles = page.locator('.todos__title')
  const expectCount = async n =>
    expect(page.locator('.todos__count')).toHaveText(n + ' items left', {
      timeout: 45000
    })
  const saved = () =>
    expect(status).toHaveText('Up to date', { timeout: 45000 })
  const response = await page.goto(lab.origin + '/connected#workspaces')
  assert.equal(response?.status(), 200)
  const signIn = page.getByRole('button', {
    name: 'Alice · North',
    exact: true
  })
  await signIn.waitFor()
  const start = performance.now()
  await signIn.click()
  await expectCount(count - 1)
  await saved()
  const pullMs = Math.round(performance.now() - start)
  await measure()
  assert.equal((await read(page)).cursor, count - 1)
  await ctx.setOffline(true)
  await expect(status).toContainText('Offline')
  await input.fill(title)
  await page.locator('.todos__form button').click()
  await expectCount(count)
  const cold = await read(page)
  assert.equal(cold.queue.length, 1)
  const [edit] = cold.queue
  assert.equal(edit.title, title)
  assert.equal(lab.accounts.operations.length, count - 1)
  lab.accounts.dropNext()
  const resume = performance.now()
  await ctx.setOffline(false)
  await saved()
  const catchUpMs = Math.round(performance.now() - resume)
  assert.equal(lab.accounts.lostReplies, 1)
  assert.deepEqual(
    lab.accounts.operations,
    [...edits, edit, edit].map(row => row.operation_id)
  )
  const all = [...edits, edit]
  checkRows(folder, all, await read(page))
  await measure()
  assert.deepEqual(
    await titles.allTextContents(),
    all.map(row => row.title)
  )
  const viewport = page.getByRole('main')
  const scrollP95Ms = await scrollFrames(viewport, false)
  await expect(titles.last()).toBeInViewport()
  await viewport.evaluate(scroll => {
    scroll.scrollTop = 0
  })
  await expect(input).toBeInViewport()
  await measure()
  const inputP95Ms = await inputDelay(input, '', 'abcdefghijklmnopqrst')
  await measure()
  await input.fill('')
  assert.deepEqual(
    await titles.allTextContents(),
    all.map(row => row.title)
  )
  assert.deepEqual(errors, [])
  const final = await read(page)
  checkRows(folder, all, final)
  assert.equal(lab.accounts.operations.length, count + 1)
  const { processInfo } = await sample.send('SystemInfo.getProcessInfo')
  const pid = processInfo.find(row => row.type === 'browser').id
  await ctx.close()
  return {
    pid,
    chrome: browser.version(),
    pullMs,
    catchUpMs,
    inputP95Ms,
    scrollP95Ms,
    rss,
    peakSampleBytes: Math.max(...rss),
    rows: final.cursor,
    pulls: lab.network.pulls,
    attempts: lab.accounts.operations.length,
    lostReplies: lab.accounts.lostReplies
  }
}
const run = async () => {
  const folder = mkdtempSync(join(tmpdir(), 'vx-react-workspace-'))
  try {
    const lab = await startLab(folder, site, site, true)
    try {
      const edits = await seed(lab)
      const browser = await chromium.launch({
        executablePath: process.env.CHROME
      })
      try {
        return await trial(lab, folder, edits, browser)
      } finally {
        await browser.close()
      }
    } finally {
      await lab.stop()
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
const out = process.env.VX_WEB_LIST_REPORT
assert(
  out && isAbsolute(out),
  'Set VX_WEB_LIST_REPORT to a fresh absolute file path'
)
assert(
  process.env.CHROME && process.env.TODO_API_BIN,
  'Set CHROME and TODO_API_BIN'
)
const source = fingerprint()
const samples = []
for (let i = 0; i < 3; i++) {
  const row = await run()
  samples.push(row)
  console.log(
    'Verified 1,000 tasks and a recovered offline edit in Chrome process',
    row.pid
  )
}
assert.deepEqual(fingerprint(), source)
const medians = summarizeList(samples)
writeFileSync(
  out,
  JSON.stringify({ source, samples, medians }, null, 2) + '\n',
  { flag: 'wx', mode: 0o600 }
)
console.log(
  source.clean ? 'Clean checkout' : 'Exploratory run with local changes'
)
console.table(medians)
