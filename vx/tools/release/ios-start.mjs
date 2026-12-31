import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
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
import { verifyKit } from '../native-kit/exact3-kit.mjs'
import { hash } from '../native-kit/exact3-payload.mjs'
import { simulatorKit } from '../native-kit/exact3-simulator.mjs'
import { verifyMobileReports } from './exact3-mobile-evidence.mjs'
import {
  repeats,
  settleMs,
  startupSeed,
  summarizeLaunches,
  verifyStartupSeed
} from './mobile-start.mjs'

const positive = n => Number.isFinite(n) && n > 0

export const startupStats = launches => {
  assert.equal(launches.length, repeats + 1)
  const pids = new Set()
  const frames = new Set()
  for (const [i, row] of launches.entries()) {
    assert.equal(row.label, i ? 'repeat-' + i : 'first')
    assert(Number.isSafeInteger(row.pid) && row.pid > 1 && !pids.has(row.pid))
    pids.add(row.pid)
    assert.match(row.treeSHA256, /^[a-f0-9]{64}$/)
    assert(!frames.has(row.treeSHA256), 'Repeated launch frame')
    frames.add(row.treeSHA256)
    assert(positive(row.launchProxyMs))
    assert(Number.isSafeInteger(row.rssKiB) && row.rssKiB > 0)
    assert(Number.isFinite(row.mainStallMs) && row.mainStallMs >= 0)
    assert(Number.isSafeInteger(row.pendingFrames) && row.pendingFrames >= 0)
    assert(Number.isSafeInteger(row.revision) && row.revision > 0)
    assert(Array.isArray(row.viewport) && row.viewport.length === 4)
    assert(
      row.viewport.every(Number.isFinite) &&
        row.viewport.slice(2).every(positive)
    )
    assert.deepEqual(row.viewport, launches[0].viewport, 'Viewport changed')
  }
  return summarizeLaunches(launches, x => x.launchProxyMs)
}

const measureIOS = async (env, root) => {
  const { product, target } = verifyKit(
    env.VX_KIT_DIR,
    env.VX_KIT_NAME,
    env.VX_KIT_RECEIPT_SHA256
  )
  assert.equal(target, 'ios')
  const notes = product === 'notes'
  const pilot = simulatorKit(root, product, env)
  const seed = startupSeed(product, root, env)
  const sizes = []
  const start = new Date().toISOString()
  for (let i = 0; i <= repeats; i++) {
    if (i) await wait(i === 1 ? settleMs : 1000)
    const label = i ? 'repeat-' + i : 'first'
    const file = product + '.sqlite'
    const work = await pilot.visit({
      label,
      expected: notes
        ? ['1 note', 'Vezham Notes', 'On this device']
        : ['Choose a workspace', 'Signed out'],
      forbidden: notes
        ? ['Cannot open local notes. Check storage and the app version.']
        : ['Local storage unavailable. Check the database and reopen.'],
      prepare(folder) {
        const path = join(folder, file)
        writeFileSync(path, seed, { flag: 'wx', mode: 0o600 })
        return notes
          ? { SIMCTL_CHILD_VX_NOTES_DATABASE: path }
          : { SIMCTL_CHILD_VX_TODO_DATABASE: path }
      },
      interact(_folder, owns, pid) {
        owns()
        const memory = execFileSync(
          '/bin/ps',
          ['-p', String(pid), '-o', 'rss='],
          { encoding: 'utf8', timeout: 5000 }
        ).trim()
        assert.match(memory, /^[1-9]\d*$/)
        owns()
        sizes.push(Number(memory))
      }
    })
    assert.equal(
      hash(readClosedNotebook(join(work, file))),
      hash(seed),
      'Startup changed the seed'
    )
    console.log('Observed', label)
  }
  const evidence = pilot.evidence()
  const launches = evidence.launches.map((row, i) => ({
    ...row,
    rssKiB: sizes[i]
  }))
  return {
    ...evidence,
    kind: 'ios-startup',
    product,
    start,
    settleMs,
    seedSHA256: hash(seed),
    launches,
    stats: startupStats(launches)
  }
}

// vx-bot/NOTE: Keep timing samples separate from the recovery counts. Require the same verified simulator, package and kit.
export const verifyIOSStart = (env, report) => {
  const {
    VX_KIT_DIR: dir,
    VX_KIT_NAME: name,
    VX_KIT_RECEIPT_SHA256: receipt,
    VX_LAB_REPORTS: reports,
    VX_LAB_FAMILY: family
  } = env
  assert(['iphone', 'ipad', 'duo'].includes(family))
  assert.equal(report.kind, 'ios-startup')
  assert.equal(report.settleMs, settleMs)
  assert.equal(new Date(report.start).toISOString(), report.start)
  const { product, target } = verifyKit(dir, name, receipt)
  assert.equal(target, 'ios')
  assert.equal(report.product, product)
  verifyMobileReports(dir, name, receipt, reports)
  const recovered = JSON.parse(
    readFileSync(join(reports, family + '-' + product + '.json'), 'utf8')
  )
  for (const key of [
    'kit',
    'receipt',
    'device',
    'bundle',
    'fingerprint',
    'packageSHA256'
  ])
    assert.deepEqual(report[key], recovered[key], 'Different recovery ' + key)
  if (product === 'notes') {
    // vx-bot/NOTE: One approved synthetic note can be used across the three models.
    const recorded = ['iphone', 'ipad', 'duo'].map(
      model =>
        JSON.parse(readFileSync(join(reports, model + '-notes.json'), 'utf8'))
          .storage.sha256.seed
    )
    assert(
      recorded.includes(report.seedSHA256),
      'Seed is absent from the verified recovery records'
    )
  }
  verifyStartupSeed(
    report,
    product,
    env.VX_NOTES_SEED_SHA256,
    env.VX_IOS_SQLITE_VERSION
  )
  const stats = startupStats(report.launches)
  assert.deepEqual(report.stats, stats, 'Incorrect timing summary')
  return { name, family, launches: report.launches.length, stats }
}

const main = async () => {
  const output = process.env.VX_IOS_START_REPORT
  if (process.argv[2] === '--verify') {
    assert.equal(process.argv.length, 3)
    assert(output, 'Set VX_IOS_START_REPORT')
    const file = lstatSync(output)
    assert(file.isFile() && file.size > 0 && file.size <= 64 * 1024)
    const report = JSON.parse(readFileSync(output, 'utf8'))
    console.log(verifyIOSStart(process.env, report))
    return
  }
  assert.equal(process.argv.length, 2)
  assert(
    output && !lstatSync(output, { throwIfNoEntry: false }),
    'Choose a new VX_IOS_START_REPORT path'
  )
  const root = mkdtempSync(join(tmpdir(), 'vx-ios-start-'))
  try {
    const report = await measureIOS(process.env, root)
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600
    })
    console.log(report.device.family, report.product, report.stats)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

if (import.meta.main) await main()
