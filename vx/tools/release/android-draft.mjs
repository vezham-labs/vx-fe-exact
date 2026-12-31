import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { readClosedNotebook } from '../../../apps/notes-native/exact3/mobile-session.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import { mobileOptions } from '../../../apps/todos-native/exact3/connected/mobile-session.mjs'
import { verifyKit } from '../native-kit/exact3-kit.mjs'
import { hash } from '../native-kit/exact3-payload.mjs'
import { fixtureTransfer } from '../native/android-fixture/transfer.mjs'
import {
  androidRss,
  appNodes,
  coldLaunch,
  visibleStartup
} from './android-start.mjs'
import { verifyMobileReports } from './exact3-mobile-evidence.mjs'
import { startupSeed, verifyStartupSeed } from './mobile-start.mjs'

const find = (ns, ...keys) =>
  ns.find(n =>
    keys.some(
      key =>
        n.text === key ||
        n['content-desc'] === key ||
        n['resource-id'] === key ||
        n['resource-id']?.endsWith('/' + key)
    )
  )
const center = n => {
  assert(n, 'Missing Android control')
  const rect = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(n.bounds)
  assert(rect)
  const [x, y, r, b] = rect.slice(1).map(Number)
  assert(r > x && b > y)
  return [String(Math.floor((x + r) / 2)), String(Math.floor((y + b) / 2))]
}

// vx-bot/NOTE: gfxinfo timestamps are nanoseconds on the device clock.
// Keep integer precision until subtraction. Ignore flagged and unfinished frames.
export const frameTimes = text => {
  const rows = []
  for (const region of text
    .split('---PROFILEDATA---')
    .filter((_, i) => i % 2)) {
    const [head, ...body] = region
      .trim()
      .split('\n')
      .map(s => s.split(','))
    const cols = ['Flags', 'IntendedVsync', 'FrameCompleted'].map(key =>
      head.indexOf(key)
    )
    if (cols.includes(-1)) continue
    for (const cells of body) {
      const [flags, first, end] = cols.map(i => cells[i])
      if (
        flags === '0' &&
        /^\d+$/.test(first) &&
        /^\d+$/.test(end) &&
        BigInt(end) > BigInt(first) &&
        BigInt(end) < 9223372036854775807n
      )
        rows.push([first, end])
    }
  }
  return rows
}

export const observeDraft = async ({ adb, sh, own, bundle, product, pid }) => {
  const notes = product === 'notes'
  const active = () => {
    own()
    assert.equal(sh('pidof', bundle), pid)
    const windows = sh('dumpsys', 'activity', 'activities')
    assert(
      windows
        .split('\n')
        .some(
          line =>
            /mResumedActivity|topResumedActivity/.test(line) &&
            line.includes(bundle + '/')
        ),
      'Wrong resumed activity'
    )
  }
  const read = () => {
    active()
    const xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
    const list = appNodes(xml, bundle)
    assert(list.length)
    return { xml, list }
  }
  const tap = async n => {
    active()
    sh('input', 'tap', ...center(n))
    await wait(480)
  }
  const memory = () => androidRss(sh('dumpsys', 'meminfo', pid), pid, bundle)
  const initial = read()
  assert(visibleStartup(initial.xml, product, bundle))
  const rss = [memory()]
  await tap(
    notes
      ? find(initial.list, 'new', 'New note')
      : find(initial.list, 'Alice · North', 'alice-north')
  )
  const screen = read()
  assert(find(screen.list, notes ? 'New note' : 'Local workspace'))
  await tap(
    notes
      ? find(screen.list, 'title', 'Title')
      : find(screen.list, 'New todo', 'What needs doing?', 'new-todo')
  )
  const editing = read()
  const field = editing.list.find(
    n => n.focused === 'true' && n.class === 'android.widget.EditText'
  )
  assert(field, 'Expected focused editable field')
  const action = notes ? 'Save' : 'Add'
  assert.equal(
    find(editing.list, action, action.toLowerCase())?.enabled,
    'false',
    'Action must start disabled'
  )
  rss.push(memory())
  active()
  sh('dumpsys', 'gfxinfo', bundle, 'reset')
  // vx-bot/NOTE: Neither interval measures a key-to-pixel response. The
  // second includes the accessibility service waiting for a settled tree.
  const now = performance.now()
  sh('input', 'text', 'Vezham%sdraft')
  const dispatchMs = performance.now() - now
  const typed = read()
  const readbackMs = performance.now() - now
  const frames = frameTimes(sh('dumpsys', 'gfxinfo', bundle, 'framestats'))
  const entered = find(typed.list, 'Vezham draft')
  const enabled = find(typed.list, action, action.toLowerCase())
  assert.equal(entered?.text, 'Vezham draft')
  assert.equal(entered.class, field.class)
  assert.equal(entered.focused, 'true')
  assert.equal(enabled?.enabled, 'true')
  center(entered)
  center(enabled)
  rss.push(memory())
  const screens = [initial, screen, editing, typed].map(x => hash(x.xml))
  return {
    rss,
    dispatchMs,
    readbackMs,
    frames,
    screens,
    action,
    draft: entered.text,
    before: false,
    after: true
  }
}

const measure = async (env, root) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: kit,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_ANDROID_SERIAL: serial
  } = env
  const metadata = verifyKit(dir, kit, receipt)
  const { bundle, target, product } = metadata
  assert.equal(target, 'android')
  const notes = product === 'notes'
  const helper = fixtureTransfer({
    ...env,
    VX_FIXTURE_RUN: randomBytes(16).toString('hex')
  })
  const adb = (...args) =>
    execFileSync('adb', ['-s', serial, ...args], {
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024
    })
      .replaceAll('\r', '')
      .trim()
  const sh = (...args) => adb('shell', ...args)
  const api = sh('getprop', 'ro.build.version.sdk')
  const system = sh('getprop', 'ro.build.fingerprint')
  assert.equal(api, '36')
  assert.match(system, /arm64.*:16\//)
  const own = () => {
    assert.equal(
      adb('emu', 'avd', 'name').split('\n')[0],
      'Medium_Phone_API_36.1'
    )
    assert.equal(sh('getprop', 'ro.build.fingerprint'), system)
  }
  own()
  if (!notes) {
    assert.match(env.VX_TODO_API_SHA256 ?? '', /^[a-f0-9]{64}$/)
    assert.equal(hash(readFileSync(env.TODO_API_BIN)), env.VX_TODO_API_SHA256)
  }
  const seed = startupSeed(product, root, env)
  const source = join(root, 'source.sqlite')
  writeFileSync(source, seed, { flag: 'wx', mode: 0o600 })
  const launches = []
  const start = new Date().toISOString()
  helper.seed(source)
  let lab, reverse
  try {
    if (!notes) {
      const site = join(root, 'site')
      mkdirSync(site)
      // vx-bot/NOTE: adb reverse preserves the HTTP Host header. Start the
      // signed-in broker on the same port as the standalone recovery test.
      const options = mobileOptions(['--android'])
      lab = await startLab(root, site, site, true, options)
      assert.equal(lab.port, String(options.brokerPort))
      const endpoint = 'tcp:' + lab.port
      adb('reverse', '--no-rebind', endpoint, endpoint)
      reverse = endpoint + ' ' + endpoint
    }
    for (let i = 1; i <= 3; i++) {
      await wait(800)
      own()
      assert(
        !sh('ps', '-A', '-o', 'NAME')
          .split(/\s+/)
          .some(n => n === bundle || n.startsWith(bundle + ':'))
      )
      const label = 'draft-' + i
      const am = sh(
        'am',
        'start',
        '-W',
        '-n',
        bundle + '/exact.android.ExactActivity'
      )
      const pid = sh('pidof', bundle)
      assert.match(pid, /^[1-9]\d+$/)
      try {
        coldLaunch(am, bundle)
        const result = await observeDraft({
          adb,
          sh,
          own,
          bundle,
          product,
          pid
        })
        launches.push({ label, pid, am, ...result })
      } finally {
        own()
        assert.equal(sh('pidof', bundle), pid)
        sh('am', 'force-stop', bundle)
      }
      await wait(550)
      const copy = join(root, label + '.sqlite')
      helper.capture(copy)
      const sha = hash(readClosedNotebook(copy))
      assert.equal(sha, hash(seed), 'Draft changed the database')
      launches.at(-1).closedSHA256 = sha
      console.log(label, product, 'verified')
    }
  } finally {
    try {
      if (
        reverse &&
        adb('reverse', '--list')
          .split('\n')
          .some(l => l.trim().split(/\s+/).slice(-2).join(' ') === reverse)
      ) {
        own()
        adb('reverse', '--remove', 'tcp:' + lab.port)
      }
    } finally {
      if (lab) await lab.stop()
    }
  }
  assert.deepEqual(verifyKit(dir, kit, receipt), metadata)
  return {
    kind: 'android-draft',
    bundle,
    kit,
    receipt,
    product,
    serial,
    api,
    system,
    start,
    seedSHA256: hash(seed),
    launches
  }
}

export const draftStats = report => {
  const { launches, bundle, product, seedSHA256 } = report
  assert(Array.isArray(launches))
  assert.equal(launches.length, 3)
  assert(['notes', 'todos'].includes(product))
  assert.match(seedSHA256, /^[a-f0-9]{64}$/)
  const pids = new Set()
  for (const [i, row] of launches.entries()) {
    assert.equal(row.label, 'draft-' + (i + 1))
    assert.equal(typeof row.pid, 'string')
    assert.match(row.pid, /^[1-9]\d+$/)
    assert(!pids.has(row.pid))
    pids.add(row.pid)
    coldLaunch(row.am, bundle)
    assert.equal(row.closedSHA256, seedSHA256)
    assert.equal(row.before, false)
    assert.equal(row.after, true)
    assert.equal(row.draft, 'Vezham draft')
    assert.equal(row.action, product === 'notes' ? 'Save' : 'Add')
    assert(Array.isArray(row.screens))
    assert.equal(row.screens.length, 4)
    assert.equal(new Set(row.screens).size, 4)
    for (const digest of row.screens) assert.match(digest, /^[a-f0-9]{64}$/)
    assert(
      row.rss.length === 3 &&
        row.rss.every(n => Number.isSafeInteger(n) && n > 0)
    )
    assert(Number.isFinite(row.dispatchMs) && row.dispatchMs > 0)
    assert(Number.isFinite(row.readbackMs) && row.readbackMs >= row.dispatchMs)
    assert(Array.isArray(row.frames) && row.frames.length <= 512)
    for (const frame of row.frames) {
      assert(
        Array.isArray(frame) &&
          frame.length === 2 &&
          frame.every(s => typeof s === 'string' && /^[1-9]\d{0,18}$/.test(s))
      )
      assert(
        BigInt(frame[0]) < BigInt(frame[1]) &&
          BigInt(frame[1]) < 9223372036854775807n
      )
    }
  }
  // vx-bot/NOTE: Collect frame statistics for the interval only. If the
  // renderer reports no completed frames the percentile is unknown.
  const median = key => launches.map(r => r[key]).sort((a, b) => a - b)[1]
  const frames = launches.flatMap(r => r.frames)
  const durations = frames
    .map(([start, end]) => Number(BigInt(end) - BigInt(start)) / 1e6)
    .sort((a, b) => a - b)
  return {
    trials: 3,
    medianAdbMs: median('dispatchMs'),
    medianReadbackMs: median('readbackMs'),
    maxObservedRssKiB: Math.max(...launches.flatMap(r => r.rss)),
    frames: frames.length,
    frameP95Ms: durations[Math.ceil(durations.length * 0.95) - 1] ?? null
  }
}

const verifyDraft = (env, report) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_LAB_REPORTS: reports
  } = env
  const { product, target } = verifyKit(dir, name, receipt)
  assert.equal(target, 'android')
  assert.equal(report.kind, 'android-draft')
  assert.equal(report.product, product)
  assert.equal(new Date(report.start).toISOString(), report.start)
  verifyMobileReports(dir, name, receipt, reports)
  const recovery = JSON.parse(
    readFileSync(join(reports, 'android-' + product + '.json'), 'utf8')
  )
  for (const key of ['kit', 'receipt', 'bundle', 'serial', 'api', 'system'])
    assert.equal(report[key], recovery[key], 'Different recovery ' + key)
  verifyStartupSeed(
    report,
    product,
    env.VX_NOTES_SEED_SHA256,
    env.VX_ANDROID_SQLITE_VERSION
  )
  return { name, stats: draftStats(report) }
}

if (import.meta.main) {
  if (process.argv[2] === '--verify') {
    assert.equal(process.argv.length, 3)
    const path = process.env.VX_ANDROID_DRAFT_REPORT
    const info = lstatSync(path)
    assert(info.isFile() && info.size > 0 && info.size <= 160 * 1024)
    console.log(
      verifyDraft(process.env, JSON.parse(readFileSync(path, 'utf8')))
    )
  } else {
    assert.equal(process.argv.length, 2)
    const output = process.env.VX_ANDROID_DRAFT_REPORT
    assert(output && !lstatSync(output, { throwIfNoEntry: false }))
    const root = mkdtempSync(join(tmpdir(), 'vx-input-'))
    try {
      const result = await measure(process.env, root)
      console.log(draftStats(result))
      writeFileSync(output, JSON.stringify(result), { flag: 'wx', mode: 0o600 })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
}
