import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { release } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { withMacControl } from '../../../../vx/tools/native-kit/exact3-control.mjs'
import {
  digest,
  manifest
} from '../../../../vx/tools/native-kit/exact3-payload.mjs'
import {
  browserMemory,
  elapsed,
  exerciseMac,
  exerciseWeb
} from './interactions.mjs'
import { macBinary } from './mac-test.mjs'
import { readDatabase, writeDatabase } from './migrate.mjs'
import { confirmRecovery, snapshot } from './recovery.mjs'
import { editLast, visitMac, visitWeb } from './visit.mjs'
import { exportWeb } from './web-copy.mjs'

const count = (all, pending, revision) =>
  all + ' left · ' + pending + ' queued · revision ' + revision
const offline = 'Sync unavailable. Changes remain on this device.'
const more = 'More changes available. Sync again.'
const done = 'Sync finished.'

export const webClient = async (browser, origin, start) => {
  const page = await browser.newPage({
    serviceWorkers: 'block',
    viewport: { width: 780, height: 640 }
  })
  page.setDefaultTimeout(30000)
  const control = id => page.getByTestId(id)
  const wait = async (counter, status) => {
    await page.waitForFunction(
      ({ counter, status }) => {
        const field = id => document.querySelector('[data-testid="' + id + '"]')
        return (
          !!field('ready') &&
          field('count')?.textContent === counter &&
          (!status || field('message')?.textContent === status)
        )
      },
      { counter, status }
    )
  }
  await page.goto(origin + '/')
  await control('signed-out').waitFor()
  const processMs = elapsed(start)
  const pickerMs = await page.evaluate(() => performance.now())
  await control('alice-north').click()
  await wait(count(0, 0, 0))
  assert.equal(await control('account').textContent(), 'Alice · North')
  const sync = async (counter, status) => {
    await control('sync').click()
    await wait(counter, status)
  }
  const read = async () => snapshot(await exportWeb(page), 'alice')
  const queue = async () => {
    for (let i = 1; i <= 68; i++) {
      await control('new-todo').fill('Browser ' + i)
      await control('add').click()
      await wait(count(i, i, 0))
    }
    await sync(count(68, 68, 0), offline)
    const data = await read()
    assert.equal(data.queue.length, 68)
    return data.queue
  }
  return { page, read, wait, queue, sync, pickerMs, processMs }
}

const macClient = async (host, database) => {
  const { send, waitFor } = host
  const press = testId => send('press', { testId })
  await waitFor(['Signed out'])
  const pickerMs = elapsed(host.start)
  const { launch_ms } = await send('metrics')
  assert(launch_ms > 0)
  await press('bob-north')
  const wait = (...texts) =>
    waitFor(['Bob · North', 'Local workspace', ...texts])
  await wait(count(0, 0, 0))
  const read = () => snapshot(readDatabase(database).entries, 'bob')
  const sync = async (counter, status) => {
    await press('sync')
    await wait(counter, status)
  }
  const queue = async () => {
    for (let i = 1; i <= 33; i++) {
      const text = 'Desktop ' + i
      await send('type', { testId: 'new-todo', text })
      await waitFor([text], 3000)
      await press('add')
      await wait(count(i, i, 0))
    }
    await sync(count(33, 33, 0), offline)
    const data = read()
    assert.equal(data.queue.length, 33)
    return data.queue
  }
  return { read, queue, sync, pickerMs, launchMs: Math.round(launch_ms) }
}

const retry = async (network, client) => {
  const before = network.pulls.length
  await client.sync(count(101, 0, 101), done)
  const until = performance.now() + 5000
  while (network.pulls.length === before) {
    assert(performance.now() < until, 'Retry never reached the Go service')
    await delay(10)
  }
  assert.deepEqual(
    network.pulls.slice(before),
    client.reopens ? ['0', '101'] : ['101']
  )
}

export const recover = async (folder, { accounts, network }, web, mac) => {
  accounts.online(false)
  const queued = [...(await web.queue()), ...(await mac.queue())]
  assert.equal(accounts.operations.length, 0)
  console.log('PASS Exact 3 held 68 browser and 33 Mac edits offline')
  accounts.online(true)
  const started = performance.now()
  await web.sync(count(68, 36, 32), more)
  await web.sync(count(68, 4, 64), more)
  await web.sync(count(68, 0, 68), done)
  const webMs = elapsed(started)
  assert.equal((await web.read()).queue.length, 0)
  const desktop = performance.now()
  await mac.sync(count(101, 1, 100), more)
  assert.deepEqual(mac.read().queue, queued.slice(-1))
  await mac.sync(count(101, 0, 101), done)
  const macMs = elapsed(desktop)
  const pull = performance.now()
  await web.sync(count(101, 0, 101), done)
  const pullMs = elapsed(pull)
  const verify = async () =>
    confirmRecovery(
      folder,
      accounts.operations,
      queued,
      await web.read(),
      mac.read()
    )
  await verify()
  await retry(network, mac)
  await retry(network, web)
  await verify()
  console.log(
    'PASS Exact 3 matched 101 tasks, receipts and changes after repeated sync'
  )
  return { times: { webMs, macMs, pullMs }, nextPull: network.pulls.length }
}

// vx-bot/NOTE: Grow the signed-in list through the same API after verifying the two offline queues.
const grow = async ({ accounts, origin }) => {
  const { ticket } = accounts.issue('alice', 'north')
  const added = new Map()
  for (let i = 102; i <= 1000; i++) {
    const row = {
      resource_id: randomUUID(),
      operation_id: randomUUID(),
      title: 'Shared ' + i,
      version: 1,
      base_version: 0,
      done: false,
      deleted: false,
      client_created_at: new Date().toISOString()
    }
    const response = await fetch(
      origin + '/api/v1/workspaces/north/mutations',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'content-type': 'application/json',
          'x-vx-lab': 'todos',
          authorization: 'Bearer ' + ticket
        },
        body: JSON.stringify(row)
      }
    )
    if (!response.ok || response.status !== 200) {
      await response.body?.cancel()
      throw new Error('Local task creation returned HTTP ' + response.status)
    }
    const saved = await response.json()
    assert.equal(saved.resource_id, row.resource_id)
    assert.equal(saved.title, row.title)
    added.set(saved.resource_id, saved)
  }
  assert.equal(added.size, 899)
  return added
}

export const largeList = async (lab, web, mac, nextPull) => {
  const added = await grow(lab)
  // vx-bot/NOTE: The clients take turns using one ordered request log. The next pull must begin where the previous one finished.
  const pull = async (client, offset) => {
    assert.equal(lab.network.pulls.length, offset)
    const start = performance.now()
    await client.sync(count(1000, 0, 1000), done)
    const ms = elapsed(start)
    const cursors = Array.from({ length: 9 }, (_, i) => String(101 + i * 100))
    if (client.reopens) cursors.unshift('0')
    assert.deepEqual(lab.network.pulls.slice(offset), cursors)
    const state = await client.read()
    assert.equal(Object.keys(state.rows).length, 1000)
    assert.equal(state.cursor, 1000)
    assert.deepEqual(state.queue, [])
    for (const [id, item] of added) assert.deepEqual(state.rows[id].row, item)
    return { ms, state, next: offset + cursors.length }
  }
  const { ms: webMs, state: browser, next } = await pull(web, nextPull)
  const { ms: macMs, state: desktop } = await pull(mac, next)
  for (const [id, entry] of Object.entries(browser.rows))
    assert.deepEqual(desktop.rows[id].row, entry.row)
  const expected = new Map(
    Object.entries(browser.rows).map(([id, { row }]) => [id, row.title])
  )
  assert.equal(new Set(expected.values()).size, 1000)
  assert.equal(lab.accounts.operations.length, 1000)
  assert.equal(new Set(lab.accounts.operations).size, 1000)
  console.log(
    'PASS both Exact 3 clients fetched nine pages and stored 1,000 tasks'
  )
  return { pages: { webMs, macMs }, expected }
}

const measure = async (folder, lab, app) => {
  const binary = macBinary(app)
  const database = join(folder, 'mac.sqlite')
  writeDatabase(database, [])
  const start = performance.now()
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    const web = await webClient(browser, lab.origin, start)
    const cdp = await browser.newBrowserCDPSession()
    const memory = [await browserMemory(cdp)]
    const desktop = await withMacControl(
      folder,
      binary,
      { VX_TODO_DATABASE: database, VX_TODO_PORT: lab.port },
      async host => {
        const mac = await macClient(host, database)
        const { times, nextPull } = await recover(folder, lab, web, mac)
        const { pages, expected } = await largeList(lab, web, mac, nextPull)
        memory.push(await browserMemory(cdp))
        const webInteraction = await exerciseWeb(web.page)
        memory.push(await browserMemory(cdp))
        const macInteraction = await exerciseMac(host)
        assert.equal(
          lab.accounts.operations.length,
          1000,
          'The timed interactions submitted an edit'
        )
        const [webPeak, macPeak] = await Promise.all([
          visitWeb(web.page, expected),
          visitMac(host, expected)
        ])
        webInteraction.peakMounted = webPeak
        macInteraction.peakMounted = macPeak
        console.log('PASS all 1,000 rendered titles and task IDs on both hosts')
        await editLast(expected, web, mac, host)
        assert.equal(lab.accounts.operations.length, 1000)
        console.log(
          'PASS both hosts completed and deleted the last task after scrolling'
        )
        const { transport } = await host.send('metrics')
        if (transport) assert.deepEqual(transport.violations, [])
        return {
          times,
          pages,
          webInteraction,
          macInteraction,
          pickerMs: mac.pickerMs,
          launchMs: mac.launchMs
        }
      }
    )
    const { times, pages, webInteraction, macInteraction, ...host } = desktop
    return {
      browser: browser.version(),
      web: {
        ...webInteraction,
        processToPickerMs: web.processMs,
        navigationToPickerMs: Math.round(web.pickerMs),
        sampledRssBytes: Math.max(...memory)
      },
      mac: { ...macInteraction, ...host },
      times,
      pages
    }
  } finally {
    await browser.close()
  }
}

export const sample = async ({ site, bundle, env, report, verify }) => {
  const version = dir =>
    execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
      encoding: 'utf8'
    }).trim()
  const inputs = () => ({
    exact: version(env.EXACT_ROOT),
    frontend: version(import.meta.dirname),
    dirty: !!execFileSync(
      'git',
      ['-C', import.meta.dirname, 'status', '--porcelain'],
      { encoding: 'utf8' }
    ).trim(),
    node: process.version,
    darwin: release(),
    arch: process.arch,
    api: digest(process.env.TODO_API_BIN),
    web: manifest(site),
    app: manifest(bundle)
  })
  const before = inputs()
  const samples = []
  for (let i = 0; i < 3; i++) {
    const row = await verify(true, measure)
    console.log('Exact 3 sample', i + 1, JSON.stringify(row))
    samples.push(row)
  }
  assert.deepEqual(inputs(), before, 'Build changed while measuring')
  assert.equal(new Set(samples.map(item => item.browser)).size, 1)
  const record = {
    kind: 'connected-todos-exact3-development',
    ...before,
    samples
  }
  writeFileSync(report, JSON.stringify(record, null, 2) + '\n', {
    mode: 0o600,
    flag: 'wx'
  })
  console.log('Verified three Exact 3 catch-up runs', report)
}
