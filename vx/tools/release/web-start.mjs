import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import { loadSite, serveNotes } from '../../../apps/notes-e2e/tools/site.mjs'
import { exactSite } from '../../../apps/notes-native/exact3/web-test.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import { browserMemory, inputDelay } from '../native-kit/browser-measure.mjs'
import { digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { localWebSite } from '../native-kit/exact3-stage.mjs'
import { env } from '../native-kit/exact3.mjs'
import { sample } from './pilot-sample.mjs'
import { schedule, summarize } from './web-start-metrics.mjs'

const root = resolve(import.meta.dirname, '../../..')
const exactNotes = localWebSite(
  join(root, 'apps/notes-native/target/exact3/web')
)
const exactTodos = localWebSite(
  join(root, 'apps/todos-native/target/exact3/connected-web/web')
)
const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const inputs = () => ({
  web: sample('web', { startupOnly: true }),
  exact: git(env.EXACT_ROOT, 'rev-parse', 'HEAD'),
  clean: [root, env.EXACT_ROOT].every(
    cwd => !git(cwd, 'status', '--porcelain')
  ),
  notes: hash(JSON.stringify(manifest(exactNotes))),
  todos: hash(JSON.stringify(manifest(exactTodos))),
  api: digest(process.env.TODO_API_BIN)
})

const actions = {
  'notes-react': ['.vn-create', 'New note'],
  'notes-exact3': ['[data-testid="new"]', 'New note'],
  'todos-react': ['.connected__profiles button', 'Alice · North'],
  'todos-exact3': ['[data-testid="alice-north"]', 'Alice · North']
}

// vx-bot/NOTE: A visible control is only a candidate. Require a real click and a working editor afterwards.
const observe = ([selector, label]) => {
  const check = () => {
    const action = document.querySelector(selector)
    if (
      action?.textContent.trim() === label &&
      !action.matches(':disabled,[aria-disabled=true]') &&
      action.getBoundingClientRect().width > 0 &&
      action.getBoundingClientRect().height > 0 &&
      action.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true
      })
    ) {
      performance.mark('vx-first-control')
    } else requestAnimationFrame(check)
  }
  requestAnimationFrame(check)
}

const start = async (client, url) => {
  const origin = new URL(url).origin
  const notes = client.startsWith('notes')
  const exact = client.endsWith('exact3')
  const [selector, label] = actions[client]
  const errors = []
  const begin = performance.now()
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 850 },
      serviceWorkers: 'block'
    })
    context.on('weberror', error => errors.push(error.error().message))
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.addInitScript(observe, actions[client])
    const response = await page.goto(url, { waitUntil: 'commit' })
    assert.equal(response?.status(), 200)
    await page.waitForFunction(
      () => performance.getEntriesByName('vx-first-control').length === 1
    )
    const launchMs = performance.now() - begin
    const action = page.locator(selector).first()
    await expect(action).toHaveText(label)
    await action.click()
    if (!notes)
      await expect(
        exact
          ? page.getByTestId('account')
          : page.locator('.connected__user strong')
      ).toHaveText(label)
    const input = exact
      ? page.getByTestId(notes ? 'body' : 'new-todo')
      : page.getByRole('textbox', { name: notes ? 'Note body' : 'New todo' })
    await expect(input).toBeVisible()
    await expect(input).toBeEditable()
    await expect(input).toHaveValue('')
    const editorMs = performance.now() - begin
    const inputP95Ms = await inputDelay(input, '', 'abcdefghijklmnopqrst')
    const metrics = await page.evaluate(() => {
      const { type, workerStart, redirectCount, transferSize } =
        performance.getEntriesByType('navigation')[0]
      return {
        type,
        workerStart,
        redirectCount,
        transferSize,
        controlMs:
          performance.getEntriesByName('vx-first-control')[0].startTime,
        paintMs: performance.getEntriesByName('first-contentful-paint')[0]
          ?.startTime
      }
    })
    const session = await browser.newBrowserCDPSession()
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    const pid = processInfo.find(p => p.type === 'browser').id
    const rssBytes = await browserMemory(session)
    await context.close()
    assert.deepEqual(errors, [])
    console.log(client, 'editor ready in', Math.round(editorMs), 'ms')
    return {
      client,
      pid,
      browser: browser.version(),
      launchMs,
      editorMs,
      inputP95Ms,
      rssBytes,
      ...metrics
    }
  } finally {
    await browser.close()
  }
}

const collect = async folder => {
  const react = loadSite()
  const exact = exactSite(exactNotes)
  const { site, select } = serveNotes(react)
  const lab = await startLab(
    folder,
    exactTodos,
    join(root, 'apps/todos/.output/public'),
    true
  )
  try {
    site.listen(0, '127.0.0.1')
    await once(site, 'listening')
    const origin = 'http://127.0.0.1:' + site.address().port
    const urls = {
      'notes-react': origin,
      'notes-exact3': origin,
      'todos-react': lab.origin + '/connected#workspaces',
      'todos-exact3': lab.origin
    }
    const rows = []
    await schedule.reduce(
      (previous, client) =>
        previous.then(async () => {
          select(client === 'notes-react' ? react : exact)
          rows.push(await start(client, urls[client]))
        }),
      Promise.resolve()
    )
    assert.deepEqual(lab.accounts.operations, [])
    return rows
  } finally {
    site.closeAllConnections()
    if (site.listening) await new Promise(done => site.close(done))
    await lab.stop()
  }
}

const output = process.env.VX_WEB_START_REPORT
assert(
  output && isAbsolute(output),
  'Set VX_WEB_START_REPORT to a new absolute report path'
)
assert(process.env.CHROME, 'Set CHROME to the local Chrome executable')
const source = inputs()
const folder = realpathSync(mkdtempSync(join(tmpdir(), 'vx-browser-start-')))
try {
  const rows = await collect(folder)
  const medians = summarize(rows)
  assert.deepEqual(inputs(), source, 'Inputs changed during measurement')
  writeFileSync(
    output,
    JSON.stringify({ source, rows, medians }, null, 2) + '\n',
    {
      flag: 'wx',
      mode: 0o600
    }
  )
  console.log(
    source.clean ? 'Clean checkouts' : 'Exploratory run with local changes'
  )
  console.table(medians)
} finally {
  rmSync(folder, { recursive: true, force: true })
}
