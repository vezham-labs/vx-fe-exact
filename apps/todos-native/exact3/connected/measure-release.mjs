import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

import {
  digest,
  manifest
} from '../../../../vx/tools/native-kit/exact3-payload.mjs'
import { verifyProbe } from '../../../../vx/tools/native-kit/exact3-script.mjs'
import { browserMemory, exerciseWeb } from './interactions.mjs'
import { macBinary } from './mac-test.mjs'
import { largeList, recover, webClient } from './measure.mjs'
import { readDatabase, writeDatabase } from './migrate.mjs'
import {
  distances,
  keys,
  scrollSteps,
  taskWindow,
  verifySeries
} from './profile.mjs'
import { confirmTail, snapshot } from './recovery.mjs'
import { visitWeb } from './visit.mjs'

const run = promisify(execFile)
const ready = 'wait-for:ready:15000'
const signedOut = 'wait-for:signed-out:15000'
const synced = '1000 left · 0 queued · revision 1000'
const wait = ['wait:150', ready]

// vx-bot/NOTE: Release builds omit the control socket. Each script uses a new home and signs in again before opening the shared SQLite copy.
const desktop = async (folder, lab, app) => {
  const binary = macBinary(app)
  const database = join(folder, 'todos.sqlite')
  writeDatabase(database, [])
  const read = () => snapshot(readDatabase(database).entries, 'bob')
  const usage = []
  const probe = async (steps, expected) => {
    const dir = mkdtempSync(join(folder, 'probe-'))
    const file = join(dir, 'report.json')
    const { stderr } = await run(
      '/usr/bin/time',
      [
        '-l',
        binary,
        '--exact-background',
        '--exact-settings-dir',
        join(dir, 'settings'),
        '--exact-probe',
        file,
        '--exact-exit-after-probe',
        '--exact-script',
        steps.join(';')
      ],
      {
        cwd: dir,
        timeout: 60000,
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          CFFIXED_USER_HOME: dir,
          TMPDIR: dir,
          LC_ALL: 'C',
          EXACT_FEEDBACK: '0',
          VX_TODO_DATABASE: database,
          VX_TODO_PORT: lab.port
        }
      }
    )
    const report = JSON.parse(readFileSync(file, 'utf8'))
    usage.push(verifyProbe(report, steps, stderr))
    const visible = new Set(report.texts)
    for (const text of expected)
      assert(
        visible.has(text),
        'Missing ' + text + ' in ' + JSON.stringify(report.texts.slice(0, 8))
      )
    return report
  }
  const launch = (steps, texts) =>
    probe(
      [signedOut, 'press:bob-north', ready, ...steps],
      ['Bob · North', 'Local workspace', ...texts]
    )
  const start = await probe([signedOut], ['Signed out'])
  const sync = (count, status) =>
    launch(['press:sync', ...wait], [count, status])
  const queue = async () => {
    lab.accounts.online(true)
    lab.network.afterProof = accounts => accounts.online(false)
    const edits = Array.from({ length: 33 }, (_, i) => [
      'type:new-todo:Desktop ' + (i + 1),
      'press:add',
      ...wait
    ]).flat()
    await launch(
      [...edits, 'press:sync', ...wait],
      [
        '33 left · 33 queued · revision 0',
        'Sync unavailable. Changes remain on this device.'
      ]
    )
    assert.equal(lab.network.afterProof, undefined)
    const { queue } = read()
    assert.deepEqual(
      queue.map(task => task.title),
      Array.from({ length: 33 }, (_, i) => 'Desktop ' + (i + 1))
    )
    return queue
  }
  const exercise = async expected => {
    const before = read()
    const titles = new Map(
      Object.values(before.rows).map(({ row }, i) => [row.title, i + 1])
    )
    const scroll = []
    for (const points of distances) {
      const result = await launch(
        [...scrollSteps(points), 'scroll-settle:tasks', 'wait:350'],
        [synced]
      )
      scroll.push({
        points,
        dispatchP95Ms: result.script.p95_ms,
        ...taskWindow(result, titles)
      })
    }
    const input = await launch(
      [
        ...Array.from(keys, (_, i) => 'type:new-todo:' + keys.slice(0, i + 1)),
        'wait:220'
      ],
      [synced, keys]
    )
    assert.deepEqual(read(), before)
    const [id] = Array.from(expected).find(
      ([, title]) => title === 'Shared 1000'
    )
    const bottom = [
      'scroll:tasks:999999',
      'scroll-settle:tasks',
      'wait:350',
      'wait-for:title-' + id + ':10000'
    ]
    await launch(
      [
        ...bottom,
        'toggle:toggle-' + id,
        ...wait,
        ...bottom,
        'press:remove-' + id,
        ...wait
      ],
      ['999 left · 2 queued · revision 1000']
    )
    const saved = read()
    assert.equal(saved.cursor, 1000)
    assert.equal(saved.queue.length, 2)
    for (const [i, row] of saved.queue.entries()) {
      assert.equal(row.resource_id, id)
      assert.equal(row.title, 'Shared 1000')
      assert.equal(row.done, true)
      assert.equal(row.deleted, i === 1)
      assert.equal(row.base_version, i + 1)
    }
    return {
      launches: usage.length,
      launchMs: start.launch_ms,
      scroll,
      inputDispatchP95Ms: input.script.p95_ms,
      peakRssBytes: Math.max(...usage)
    }
  }
  return { queue, sync, read, exercise, reopens: true }
}

// vx-bot/NOTE: Run recovery after sampling to keep timing and peak RSS
// comparable with previous 11-launch measurements.
const replayLast = async (folder, accounts, web, mac) => {
  const pending = mac.read()
  const [toggle, remove] = pending.queue.map(edit => edit.operation_id)
  const start = accounts.operations.length
  assert.equal(start, 1000)
  assert.equal(accounts.lostReplies, 0)
  accounts.dropNext()
  await mac.sync(
    '999 left · 2 queued · revision 1000',
    'Sync unavailable. Changes remain on this device.'
  )
  assert.deepEqual(mac.read(), pending)
  assert.equal(accounts.lostReplies, 1)
  assert.deepEqual(accounts.operations.slice(start), [toggle])
  await web.sync('999 left · 0 queued · revision 1001', 'Sync finished.')
  confirmTail(folder, pending, await web.read(), 1)

  const restored = '999 left · 0 queued · revision 1002'
  await mac.sync(restored, 'Sync finished.')
  const accepted = mac.read()
  confirmTail(folder, pending, accepted, 2)
  await web.sync(restored, 'Sync finished.')
  const peer = await web.read()
  assert.equal(peer.scope.accountId, 'alice')
  const result = confirmTail(folder, pending, peer, 2)
  await mac.sync(restored, 'Sync finished.')
  assert.deepEqual(mac.read(), accepted)
  confirmTail(folder, pending, accepted, 2)
  const sent = accounts.operations.slice(start)
  assert.deepEqual(sent, [toggle, toggle, remove])
  return { attempts: sent.length, lostReplies: accounts.lostReplies, ...result }
}

const workload = async (folder, lab, app) => {
  const start = performance.now()
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  try {
    const web = await webClient(browser, lab.origin, start)
    const cdp = await browser.newBrowserCDPSession()
    const memory = [await browserMemory(cdp)]
    const mac = await desktop(folder, lab, app)
    const { times, nextPull } = await recover(folder, lab, web, mac)
    const { pages, expected } = await largeList(lab, web, mac, nextPull)
    memory.push(await browserMemory(cdp))
    const interaction = await exerciseWeb(web.page)
    memory.push(await browserMemory(cdp))
    const peakMounted = await visitWeb(web.page, expected)
    const performanceMac = await mac.exercise(expected)
    const replay = await replayLast(folder, lab.accounts, web, mac)
    return {
      replay,
      browser: browser.version(),
      times,
      pages,
      web: {
        ...interaction,
        peakMounted,
        processToPickerMs: web.processMs,
        navigationToPickerMs: web.pickerMs,
        sampledRssBytes: Math.max(...memory)
      },
      mac: performanceMac
    }
  } finally {
    await browser.close()
  }
}

export const sampleOptimized = async (site, verify) => {
  const fixtures = () => ({
    api: digest(process.env.TODO_API_BIN),
    web: manifest(site)
  })
  const inputs = fixtures()
  const samples = []
  for (let i = 0; i < 3; i++) {
    const row = await verify(true, workload)
    samples.push(row)
    console.log('Optimized Todos sample', i + 1, JSON.stringify(row))
  }
  verifySeries(samples)
  assert.deepEqual(fixtures(), inputs)
  return { kind: 'connected-todos-exact3-optimized', ...inputs, samples }
}
