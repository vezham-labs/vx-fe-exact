import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { readClosedNotebook } from '../../../apps/notes-native/exact3/mobile-session.mjs'
import { fixtureTransfer } from '../native/android-fixture/transfer.mjs'
import { verifyKit } from './exact3-kit.mjs'
import { verifyMobileReports } from './exact3-mobile-evidence.mjs'
import { hash } from './exact3-payload.mjs'
import {
  repeats,
  settleMs,
  startupSeed,
  summarizeLaunches,
  verifyStartupSeed
} from './mobile-start.mjs'

const activity = bundle => bundle + '/exact.android.ExactActivity'
const readMetric = (text, field) => {
  const fields = Array.from(text.matchAll(field))
  assert.equal(fields.length, 1, 'Expected one Android measurement')
  const value = Number(fields[0][1])
  assert(Number.isSafeInteger(value) && value > 0)
  return value
}

export const coldLaunch = (output, bundle) => {
  const lines = output.split('\n')
  for (const [key, expected] of [
    ['Status', 'ok'],
    ['LaunchState', 'COLD'],
    ['Activity', activity(bundle)]
  ]) {
    assert.deepEqual(
      lines.filter(line => line.startsWith(key + ':')),
      [key + ': ' + expected]
    )
  }
  assert.equal(lines.at(-1), 'Complete')
  return readMetric(output, /^TotalTime: (\d+)$/gm)
}

export const androidRss = (text, pid, bundle) => {
  assert(text.includes('MEMINFO in pid ' + pid + ' [' + bundle + ']'))
  return readMetric(text, /\bTOTAL RSS:\s*(\d+)\b/g)
}

export const appNodes = (xml, bundle) =>
  Array.from(xml.matchAll(/<node\s+([^>]+)>/g), match =>
    Object.fromEntries(
      Array.from(match[1].matchAll(/([\w-]+)="([^"]*)"/g), pair => [
        pair[1],
        pair[2]
      ])
    )
  ).filter(node => node.package === bundle)

export const visibleStartup = (xml, product, bundle) => {
  const nodes = appNodes(xml, bundle)
  const labels =
    product === 'notes'
      ? ['1 note', 'Vezham Notes', 'On this device']
      : ['Choose a workspace', 'Signed out']
  return labels.every(text =>
    nodes.some(node => {
      const rect = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(node.bounds)
      return (
        rect &&
        Number(rect[3]) > Number(rect[1]) &&
        Number(rect[4]) > Number(rect[2]) &&
        (node.text === text || node['content-desc'] === text)
      )
    })
  )
}

export const androidStats = (launches, bundle) => {
  const pids = new Set()
  for (const [i, row] of launches.entries()) {
    assert.equal(row.label, i ? 'repeat-' + i : 'first')
    assert.match(row.pid, /^[1-9]\d+$/)
    assert(!pids.has(row.pid), 'Expected a new process')
    pids.add(row.pid)
    assert.equal(row.totalTimeMs, coldLaunch(row.am, bundle))
    assert(Number.isSafeInteger(row.rssKiB) && row.rssKiB > 0)
    assert.match(row.uiSHA256, /^[a-f0-9]{64}$/)
  }
  return summarizeLaunches(launches, x => x.totalTimeMs)
}

const installedKit = env => {
  const kit = verifyKit(
    env.VX_KIT_DIR,
    env.VX_KIT_NAME,
    env.VX_KIT_RECEIPT_SHA256
  )
  assert.equal(kit.target, 'android')
  return kit
}

const measure = async (env, folder) => {
  const { VX_ANDROID_SERIAL: serial } = env
  const kit = installedKit(env)
  const { bundle, product } = kit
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
  const seed = startupSeed(product, folder, env)
  const source = join(folder, 'seed.sqlite')
  writeFileSync(source, seed, { flag: 'wx', mode: 0o600 })
  const api = sh('getprop', 'ro.build.version.sdk')
  const system = sh('getprop', 'ro.build.fingerprint')
  assert.equal(api, '36')
  assert.match(system, /arm64.*:16\//)
  const launches = []
  const start = new Date().toISOString()
  // vx-bot/NOTE: The fixture requires a clean virtual device and checks both package hashes before each export.
  helper.seed(source)
  for (let i = 0; i <= repeats; i++) {
    await wait(i === 1 ? settleMs : 1000)
    const label = i ? 'repeat-' + i : 'first'
    assert(
      !sh('ps', '-A', '-o', 'NAME')
        .split(/\s+/)
        .some(p => p === bundle || p.startsWith(bundle + ':'))
    )
    const am = sh('am', 'start', '-W', '-n', activity(bundle))
    const totalTimeMs = coldLaunch(am, bundle)
    const pid = sh('pidof', bundle)
    assert.match(pid, /^[1-9]\d+$/)
    const own = () => {
      assert.equal(
        adb('emu', 'avd', 'name').split('\n')[0],
        'Medium_Phone_API_36.1'
      )
      assert.equal(sh('getprop', 'ro.build.fingerprint'), system)
      assert.equal(sh('pidof', bundle), pid)
    }
    try {
      let ui
      for (let attempt = 0; attempt < 3; attempt++) {
        own()
        const xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        if (visibleStartup(xml, product, bundle)) {
          ui = hash(xml)
          break
        }
        await wait(500)
      }
      assert(ui, 'Missing the expected Android startup screen')
      own()
      const rssKiB = androidRss(sh('dumpsys', 'meminfo', pid), pid, bundle)
      launches.push({ label, pid, am, totalTimeMs, rssKiB, uiSHA256: ui })
    } finally {
      own()
      sh('am', 'force-stop', bundle)
    }
    await wait(550)
    const copy = join(folder, label + '.sqlite')
    helper.capture(copy)
    assert.equal(
      hash(readClosedNotebook(copy)),
      hash(seed),
      'Startup changed the database'
    )
    console.log('Observed', label, totalTimeMs)
  }
  assert.deepEqual(installedKit(env), kit)
  return {
    kind: 'android-startup',
    kit: env.VX_KIT_NAME,
    receipt: env.VX_KIT_RECEIPT_SHA256,
    bundle,
    product,
    serial,
    api,
    system,
    start,
    settleMs,
    seedSHA256: hash(seed),
    launches,
    stats: androidStats(launches, bundle)
  }
}

export const verifyAndroidStart = (env, report) => {
  const { product, bundle } = installedKit(env)
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_LAB_REPORTS: reports
  } = env
  assert.equal(report.kind, 'android-startup')
  assert.equal(report.settleMs, settleMs)
  assert.equal(new Date(report.start).toISOString(), report.start)
  assert.equal(report.product, product)
  verifyMobileReports(dir, name, receipt, reports)
  const recovery = JSON.parse(
    readFileSync(join(reports, 'android-' + product + '.json'), 'utf8')
  )
  for (const k of ['kit', 'receipt', 'bundle', 'serial', 'api', 'system'])
    assert.equal(report[k], recovery[k], 'Different Android ' + k)
  verifyStartupSeed(
    report,
    product,
    recovery.storage.sha256?.seed,
    env.VX_ANDROID_SQLITE_VERSION
  )
  const stats = androidStats(report.launches, bundle)
  assert.deepEqual(stats, report.stats)
  return { name, launches: report.launches.length, stats }
}

if (import.meta.main) {
  const out = process.env.VX_ANDROID_START_REPORT
  assert(out, 'Choose a private VX_ANDROID_START_REPORT path')
  if (process.argv[2] === '--verify') {
    assert.equal(process.argv.length, 3)
    const file = lstatSync(out)
    assert(file.isFile() && file.size > 0 && file.size <= 64 * 1024)
    console.log(
      verifyAndroidStart(process.env, JSON.parse(readFileSync(out, 'utf8')))
    )
  } else {
    assert.equal(process.argv.length, 2)
    assert(!lstatSync(out, { throwIfNoEntry: false }), 'Use a new report path')
    const root = mkdtempSync(join(tmpdir(), 'vx-android-start-'))
    try {
      const result = await measure(process.env, root)
      writeFileSync(out, JSON.stringify(result, null, 2) + '\n', {
        mode: 0o600,
        flag: 'wx'
      })
      console.log(result.product, result.stats)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
}
